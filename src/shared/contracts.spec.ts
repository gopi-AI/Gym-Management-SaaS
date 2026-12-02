import { createEventEnvelope, ATTENDANCE_EVENT_VERSION, EventEnvelope } from '@gym-management/contracts';

describe('shared contracts workspace entry point', () => {
  it('exposes runtime exports and typed envelopes through the package root', () => {
    const envelope: EventEnvelope<{ memberId: string }> = createEventEnvelope(
      'AttendanceEventRecorded', ATTENDANCE_EVENT_VERSION, 'organization-a',
      { memberId: 'member-a' }, 'correlation-a', 'cause-a',
    );
    expect(envelope).toMatchObject({
      eventType: 'AttendanceEventRecorded', eventVersion: 'v1',
      organizationId: 'organization-a', payload: { memberId: 'member-a' },
      correlationId: 'correlation-a', causationId: 'cause-a',
    });
    expect(envelope.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(envelope.occurredAt))).toBe(false);
  });
});
