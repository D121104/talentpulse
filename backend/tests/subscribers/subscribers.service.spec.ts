import { ForbiddenException } from '@nestjs/common';
import { SubscribersService } from 'src/subscribers/subscribers.service';
import { Role } from 'src/decorator/customize';

describe('SubscribersService soft-delete restore', () => {
  const user = {
    _id: 'cand-1',
    email: 'Candidate.Free1@talentpulse.vn',
    name: 'Candidate Free',
    role: Role.USER,
  } as any;

  it('restores a soft-deleted subscription in createOrUpdate instead of failing unique email constraint', async () => {
    const softDeletedRow: any = {
      _id: 'sub-1',
      userId: user._id,
      email: 'candidate.free1@talentpulse.vn',
      skills: [],
      isActive: true,
      isDeleted: true,
      deletedAt: new Date('2026-12-19T00:00:00Z'),
      deletedBy: { _id: user._id, email: user.email },
    };

    const subscriberRepo: any = {
      findOne: jest.fn(async (opts: any) => {
        if (opts?.where?.isDeleted === false) {
          return softDeletedRow.isDeleted ? null : softDeletedRow;
        }
        return softDeletedRow;
      }),
      save: jest.fn(async (entity: any) => {
        Object.assign(softDeletedRow, entity);
        return softDeletedRow;
      }),
      create: jest.fn(),
    };
    const skillRepo: any = {
      find: jest.fn().mockResolvedValue([{ _id: '11111111-1111-4111-8111-111111111111', name: 'NestJS' }]),
    };

    const service = new SubscribersService(subscriberRepo, skillRepo);
    const result = await service.createOrUpdate(
      {
        email: user.email,
        skills: ['11111111-1111-4111-8111-111111111111'],
      },
      user,
    );

    expect(subscriberRepo.create).not.toHaveBeenCalled();
    expect(softDeletedRow.isDeleted).toBe(false);
    expect(softDeletedRow.deletedAt).toBeNull();
    expect(softDeletedRow.deletedBy).toBeNull();
    expect(result?._id).toBe('sub-1');
  });

  it('blocks re-claiming a soft-deleted email owned by another user', async () => {
    const otherUserRow: any = {
      _id: 'sub-other',
      userId: 'other-user-id',
      email: 'shared@talentpulse.vn',
      skills: [],
      isDeleted: true,
      deletedAt: new Date(),
    };

    const subscriberRepo: any = {
      findOne: jest.fn(async (opts: any) => {
        if (opts?.where?.userId === user._id) return null;
        if (opts?.where?.email === 'shared@talentpulse.vn') return otherUserRow;
        return null;
      }),
      save: jest.fn(),
      create: jest.fn(),
    };

    const service = new SubscribersService(subscriberRepo, { find: jest.fn() } as any);

    await expect(
      service.createOrUpdate({ email: 'shared@talentpulse.vn', skills: [] }, user),
    ).rejects.toThrow(ForbiddenException);
    expect(subscriberRepo.save).not.toHaveBeenCalled();
  });

  it('restores a soft-deleted row in toggleMyActive instead of creating a duplicate email row', async () => {
    const softDeletedRow: any = {
      _id: 'sub-2',
      userId: user._id,
      email: 'candidate.free1@talentpulse.vn',
      skills: [],
      isActive: false,
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: { _id: user._id, email: user.email },
    };

    const subscriberRepo: any = {
      findOne: jest.fn(async (opts: any) => {
        if (opts?.where?.isDeleted === false) return null;
        return softDeletedRow;
      }),
      save: jest.fn(async (entity: any) => entity),
      create: jest.fn(),
    };

    const service = new SubscribersService(subscriberRepo, { find: jest.fn() } as any);
    const toggled = await service.toggleMyActive(user);

    expect(subscriberRepo.create).not.toHaveBeenCalled();
    expect(toggled.isDeleted).toBe(false);
    expect(toggled.deletedAt).toBeNull();
    expect(toggled.isActive).toBe(true);
  });
});
