import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { writeApiToken } from '@/lib/apiToken';
import { useUiStore } from '@/state/uiStore';

/** Opens when the Pod rejects a change for lack of the API token (P7-4). */
export function TokenPrompt() {
  const { tokenRequired, setTokenRequired } = useUiStore();
  const [token, setToken] = useState('');
  const queryClient = useQueryClient();

  const save = () => {
    writeApiToken(token);
    setToken('');
    setTokenRequired(false);
    void queryClient.invalidateQueries();
  };

  return (
    <Dialog open={tokenRequired} onOpenChange={setTokenRequired}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>API token required</DialogTitle>
          <DialogDescription>
            This Pod only accepts changes with its API token. Enter it once; this browser remembers
            it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="api-token">Token</Label>
          <Input
            id="api-token"
            type="password"
            autoComplete="current-password"
            value={token}
            onChange={(event) => {
              setToken(event.target.value);
            }}
          />
        </div>
        <DialogFooter>
          <Button className="min-h-11" disabled={token.length < 16} onClick={save}>
            Save token
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
