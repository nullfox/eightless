// Sets or clears the Pod's API token. Once set, the Pod refuses changes without it; this browser
// keeps a copy so it can keep making them.
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { readApiToken, writeApiToken } from '@/lib/apiToken';
import { useTRPC } from '@/lib/trpc';
import { SettingsHint, SettingsSection } from './SettingsLayout.tsx';

const MIN_TOKEN_LENGTH = 16;

export function ApiTokenSection() {
  const trpc = useTRPC();
  const tokenId = useId();
  const [token, setToken] = useState('');
  const setApiToken = useMutation(
    trpc.system.setApiToken.mutationOptions({
      onSuccess: (_result, input) => {
        writeApiToken(input.token ?? undefined);
        setToken('');
        toast.success(input.token === null ? 'API token cleared' : 'API token set');
      },
      onError: (error) => {
        toast.error(`API token not changed: ${error.message}`);
      },
    }),
  );
  // Re-read on every render: the mutation's state change re-renders after a write.
  const hasLocalToken = readApiToken() !== undefined;
  const tooShort = token.length < MIN_TOKEN_LENGTH;

  return (
    <SettingsSection title="API token">
      <p className="text-sm">
        {hasLocalToken
          ? 'This browser has an API token saved.'
          : 'This browser has no API token saved.'}
      </p>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!tooShort) setApiToken.mutate({ token });
        }}
      >
        <Label htmlFor={tokenId}>New token</Label>
        <Input
          id={tokenId}
          type="password"
          autoComplete="new-password"
          className="min-h-11"
          value={token}
          aria-describedby={`${tokenId}-hint`}
          onChange={(event) => {
            setToken(event.target.value);
          }}
        />
        <p id={`${tokenId}-hint`} className="text-muted-foreground text-sm">
          At least {MIN_TOKEN_LENGTH} characters.
        </p>
        <Button type="submit" className="min-h-11" disabled={tooShort || setApiToken.isPending}>
          Set token
        </Button>
      </form>
      <Button
        variant="outline"
        className="min-h-11"
        disabled={setApiToken.isPending}
        onClick={() => {
          setApiToken.mutate({ token: null });
        }}
      >
        Clear token
      </Button>
      <SettingsHint>
        With a token set, anything on your network can still read from the Pod, but only browsers
        with the token can change it. Clearing the token opens changes to the whole network again.
      </SettingsHint>
    </SettingsSection>
  );
}
