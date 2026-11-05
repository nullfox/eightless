// The dac.sock link. Free Sleep listens on the socket; the Pod's Franken process connects to it.
// One request is in flight at a time; a response that does not arrive in time marks the socket
// stale and closes it, and the next request waits for Franken to reconnect.
import { appendFile, unlink } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import type { ConnectionState } from '../podDriver.ts';
import { FRAME_SEPARATOR, FrameReader } from './protocol.ts';

export type FrankenConnectionOptions = {
  socketPath: string;
  /** Old server: 10 s. */
  responseTimeoutMs: number;
  /** How long to wait for Franken to connect before restarting the listener. Old server: 25 s. */
  connectTimeoutMs: number;
  /** Old server: 10. */
  maxConnectAttempts: number;
  /** P3-7: append every request/response pair here as JSON lines (development only). */
  recordFile: string | undefined;
  now: () => number;
};

export class FrankenTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrankenTimeoutError';
  }
}

export class FrankenConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrankenConnectionError';
  }
}

type Waiter<T> = { resolve: (value: T) => void; reject: (error: Error) => void };

export class FrankenConnection {
  private readonly options: FrankenConnectionOptions;
  private server: Server | undefined;
  private socket: Socket | undefined;
  /** A connection that arrived while none was being waited for (the old server kept the newest). */
  private spareSocket: Socket | undefined;
  private socketWaiter: Waiter<Socket> | undefined;
  private connecting: Promise<Socket> | undefined;
  private reader = new FrameReader();
  /** Frames nobody was waiting for are handed to the next request, as the old server did. */
  private unclaimedFrames: string[] = [];
  private frameWaiter: Waiter<string> | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private state: ConnectionState;
  private closed = false;
  private connects = 0;

  constructor(options: FrankenConnectionOptions) {
    this.options = options;
    this.state = { kind: 'connecting', since: options.now() };
  }

  connectionState(): ConnectionState {
    return this.state;
  }

  /** Connections after the first one. */
  reconnectCount(): number {
    return Math.max(0, this.connects - 1);
  }

  /** Sends one framed message and resolves with the next frame. Requests run one at a time. */
  request(message: string): Promise<string> {
    const run = () => this.exchange(message);
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.socketWaiter?.reject(new FrankenConnectionError('Connection closed'));
    this.socket?.destroy();
    this.spareSocket?.destroy();
    await this.closeServer();
  }

  private async exchange(message: string): Promise<string> {
    const socket = await this.ensureConnected();
    await new Promise<void>((resolve, reject) => {
      socket.write(`${message}${FRAME_SEPARATOR}`, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    const response = await this.readFrame(socket);
    if (this.options.recordFile !== undefined) {
      const line = JSON.stringify({ at: this.options.now(), request: message, response });
      await appendFile(this.options.recordFile, `${line}\n`);
    }
    return response;
  }

  private readFrame(socket: Socket): Promise<string> {
    const queued = this.unclaimedFrames.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.frameWaiter = undefined;
        // A late response would be read as the answer to the next request; drop the socket.
        this.dropSocket(socket);
        reject(
          new FrankenTimeoutError(
            `No Franken response within ${String(this.options.responseTimeoutMs)} ms`,
          ),
        );
      }, this.options.responseTimeoutMs);
      this.frameWaiter = {
        resolve: (frame) => {
          clearTimeout(timer);
          resolve(frame);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
    });
  }

  private ensureConnected(): Promise<Socket> {
    if (this.socket && !this.socket.destroyed) return Promise.resolve(this.socket);
    this.connecting ??= this.connect().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }

  /** Waits for Franken, restarting the listener after each timeout, up to maxConnectAttempts. */
  private async connect(): Promise<Socket> {
    this.state = { kind: 'connecting', since: this.options.now() };
    for (let attempt = 1; attempt <= this.options.maxConnectAttempts; attempt++) {
      if (this.closed) throw new FrankenConnectionError('Connection closed');
      await this.listen();
      try {
        const socket = await this.waitForSocket();
        this.adopt(socket);
        this.connects++;
        this.state = { kind: 'connected', since: this.options.now() };
        return socket;
      } catch (error) {
        if (!(error instanceof FrankenTimeoutError)) throw error;
        await this.closeServer();
      }
    }
    const reason = `Franken did not connect after ${String(this.options.maxConnectAttempts)} attempts`;
    this.state = { kind: 'failed', since: this.options.now(), reason };
    throw new FrankenConnectionError(reason);
  }

  private waitForSocket(): Promise<Socket> {
    const spare = this.spareSocket;
    this.spareSocket = undefined;
    if (spare && !spare.destroyed) return Promise.resolve(spare);
    return new Promise<Socket>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.socketWaiter = undefined;
        reject(new FrankenTimeoutError('Timed out waiting for Franken to connect'));
      }, this.options.connectTimeoutMs);
      this.socketWaiter = {
        resolve: (socket) => {
          clearTimeout(timer);
          resolve(socket);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
    });
  }

  private dropSocket(socket: Socket): void {
    if (this.socket === socket) {
      this.socket = undefined;
      this.state = { kind: 'connecting', since: this.options.now() };
    }
    socket.destroy();
  }

  private adopt(socket: Socket): void {
    this.socket = socket;
    this.reader = new FrameReader();
    this.unclaimedFrames = [];
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      for (const frame of this.reader.push(chunk)) {
        const waiter = this.frameWaiter;
        this.frameWaiter = undefined;
        if (waiter) waiter.resolve(frame);
        else this.unclaimedFrames.push(frame);
      }
    });
    let lastError: Error | undefined;
    // 'close' follows every 'error'; the error is reported to the waiting request there.
    socket.on('error', (error) => {
      lastError = error;
    });
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.state = { kind: 'connecting', since: this.options.now() };
      const waiter = this.frameWaiter;
      this.frameWaiter = undefined;
      waiter?.reject(
        new FrankenConnectionError(
          `Franken disconnected${lastError ? `: ${lastError.message}` : ''}`,
        ),
      );
    });
  }

  private handleIncoming(socket: Socket): void {
    // Without a listener a socket error would crash the process; the socket closes after it.
    socket.on('error', () => undefined);
    const waiter = this.socketWaiter;
    this.socketWaiter = undefined;
    if (waiter) {
      waiter.resolve(socket);
      return;
    }
    this.spareSocket?.destroy();
    this.spareSocket = socket;
  }

  private async listen(): Promise<void> {
    if (this.server) return;
    try {
      await unlink(this.options.socketPath);
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    }
    const server = createServer((socket) => {
      this.handleIncoming(socket);
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.options.socketPath, () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
  }

  private async closeServer(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  }
}
