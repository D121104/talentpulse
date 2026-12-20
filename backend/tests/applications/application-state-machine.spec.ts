import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ApplicationStateMachine } from 'src/applications/application-state-machine';
import { ApplicationStatus } from 'src/applications/entities/application.entity';
import { Role } from 'src/decorator/customize';

describe('ApplicationStateMachine', () => {
  it('allows valid HR transitions including both SUITABLE and legacy APPROVED', () => {
    expect(() =>
      ApplicationStateMachine.validateTransition({
        currentStatus: ApplicationStatus.PENDING,
        targetStatus: ApplicationStatus.REVIEWING,
        userRole: Role.HR,
        isOwner: false,
      }),
    ).not.toThrow();

    expect(() =>
      ApplicationStateMachine.validateTransition({
        currentStatus: ApplicationStatus.INTERVIEWING,
        targetStatus: ApplicationStatus.SUITABLE,
        userRole: Role.HR,
        isOwner: false,
      }),
    ).not.toThrow();

    expect(() =>
      ApplicationStateMachine.validateTransition({
        currentStatus: ApplicationStatus.INTERVIEWING,
        targetStatus: ApplicationStatus.APPROVED,
        userRole: Role.HR,
        isOwner: false,
      }),
    ).not.toThrow();
  });

  it('allows owner to withdraw PENDING application and blocks non-owner', () => {
    expect(() =>
      ApplicationStateMachine.validateTransition({
        currentStatus: ApplicationStatus.PENDING,
        targetStatus: ApplicationStatus.WITHDRAWN,
        userRole: Role.USER,
        isOwner: true,
      }),
    ).not.toThrow();

    expect(() =>
      ApplicationStateMachine.validateTransition({
        currentStatus: ApplicationStatus.PENDING,
        targetStatus: ApplicationStatus.WITHDRAWN,
        userRole: Role.USER,
        isOwner: false,
      }),
    ).toThrow(ForbiddenException);
  });

  it('rejects transitions out of terminal statuses including APPROVED and SUITABLE', () => {
    for (const terminalStatus of [
      ApplicationStatus.SUITABLE,
      ApplicationStatus.APPROVED,
      ApplicationStatus.REJECTED,
      ApplicationStatus.WITHDRAWN,
    ]) {
      expect(ApplicationStateMachine.isTerminal(terminalStatus)).toBe(true);
      expect(() =>
        ApplicationStateMachine.validateTransition({
          currentStatus: terminalStatus,
          targetStatus: ApplicationStatus.REVIEWING,
          userRole: Role.ADMIN,
          isOwner: false,
        }),
      ).toThrow(BadRequestException);
    }
  });

  it('allows re-apply only for ended non-passed lifecycles (REJECTED and WITHDRAWN)', () => {
    expect(ApplicationStateMachine.canReapply(ApplicationStatus.WITHDRAWN)).toBe(true);
    expect(ApplicationStateMachine.canReapply(ApplicationStatus.REJECTED)).toBe(true);

    for (const blockedStatus of [
      ApplicationStatus.PENDING,
      ApplicationStatus.REVIEWING,
      ApplicationStatus.CONSIDERING,
      ApplicationStatus.INTERVIEWING,
      ApplicationStatus.SUITABLE,
      ApplicationStatus.APPROVED,
    ]) {
      expect(ApplicationStateMachine.canReapply(blockedStatus)).toBe(false);
    }

    expect(ApplicationStateMachine.isPassed(ApplicationStatus.SUITABLE)).toBe(true);
    expect(ApplicationStateMachine.isPassed(ApplicationStatus.APPROVED)).toBe(true);
    expect(ApplicationStateMachine.isPassed(ApplicationStatus.WITHDRAWN)).toBe(false);
    expect(ApplicationStateMachine.isPassed(ApplicationStatus.REJECTED)).toBe(false);
  });
});
