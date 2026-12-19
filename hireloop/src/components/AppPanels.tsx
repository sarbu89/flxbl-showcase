import { useState } from 'preact/hooks';
import type { Interview } from '../flxbl/_generated';
import { ApplicationDrawer } from './ApplicationDrawer';
import { RecordOutcomeModal, ScheduleInterviewModal } from './modals';

/**
 * Shared overlay state for pages that open an application drawer.
 * Drawer → schedule interview → record outcome all stay in sync through the
 * workspace store, so a mutation in a modal updates the drawer underneath.
 */
export function useAppPanels() {
  const [openAppId, setOpenAppId] = useState<string | null>(null);
  const [scheduleFor, setScheduleFor] = useState<string | null | undefined>(undefined);
  const [outcomeFor, setOutcomeFor] = useState<Interview | null>(null);

  const panels = (
    <>
      <ApplicationDrawer
        applicationId={openAppId}
        onClose={() => setOpenAppId(null)}
        onSchedule={(id) => setScheduleFor(id)}
        onRecordOutcome={(iv) => setOutcomeFor(iv)}
      />
      <ScheduleInterviewModal
        open={scheduleFor !== undefined}
        applicationId={scheduleFor ?? undefined}
        onClose={() => setScheduleFor(undefined)}
      />
      <RecordOutcomeModal open={!!outcomeFor} interview={outcomeFor} onClose={() => setOutcomeFor(null)} />
    </>
  );

  return {
    openApp: (appId: string) => setOpenAppId(appId),
    scheduleInterview: (applicationId?: string) => setScheduleFor(applicationId ?? null),
    recordOutcome: (interview: Interview) => setOutcomeFor(interview),
    panels,
  };
}
