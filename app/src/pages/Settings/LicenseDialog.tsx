import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { LICENSE_TEXT } from './licenseText.ts';
import { NAV_ROW_CLASS, NavRowChevron } from './SettingsLayout.tsx';

export function LicenseDialog() {
  return (
    <Dialog>
      <DialogTrigger className={NAV_ROW_CLASS}>
        <span className="flex-1">License and disclaimer</span>
        <NavRowChevron />
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Open Source Disclaimer and License Agreement</DialogTitle>
        </DialogHeader>
        <pre className="max-h-[60dvh] overflow-y-auto font-sans text-xs leading-relaxed break-words whitespace-pre-wrap">
          {LICENSE_TEXT}
        </pre>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" className="min-h-11">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
