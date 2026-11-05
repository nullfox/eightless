import { GITHUB_REPO, type Settings, type Side } from '@free-sleep/shared';
import { Droplets, Plane, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function PrimingNotice() {
  return (
    <Alert>
      <RefreshCw aria-hidden />
      <AlertDescription>The Pod is priming.</AlertDescription>
    </Alert>
  );
}

/** While either side is away, the server applies temperature changes to both sides. */
export function AwayNotice({ settings, side }: { settings: Settings; side: Side }) {
  const otherSide = side === 'left' ? 'right' : 'left';
  const thisAway = settings[side].awayMode;
  const otherAway = settings[otherSide].awayMode;
  const message =
    thisAway && otherAway
      ? 'Both sides are in away mode, temperature settings will apply to both sides.'
      : otherAway
        ? 'The other side is in away mode, temperature settings will apply to both sides.'
        : thisAway
          ? 'This side is in away mode, temperature control is unavailable.'
          : undefined;
  if (message === undefined) return null;
  return (
    <Alert>
      <Plane aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

/** The hub reports the tank as the strings 'true' (fine) and 'false' (low). */
export function WaterNotice({ waterLevel }: { waterLevel: string }) {
  if (waterLevel === 'true') return null;
  return (
    <Alert>
      <Droplets aria-hidden />
      <AlertDescription>
        {waterLevel === 'false' ? (
          'The water tank is low or empty. Refill the water tank.'
        ) : (
          <>
            Unexpected water level from the Pod: “{waterLevel}”. Please{' '}
            <a href={`https://github.com/${GITHUB_REPO}/issues`}>open an issue</a> with this
            message.
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
