import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { LocalAuthGuard } from 'src/auth/local-auth.guard';

describe('LocalAuthGuard', () => {
  const guard = new LocalAuthGuard();

  it('throws clear Vietnamese BadRequestException when Passport reports missing credentials', () => {
    expect(() =>
      guard.handleRequest(null, false, { message: 'Missing credentials' }),
    ).toThrow(BadRequestException);

    try {
      guard.handleRequest(null, false, { message: 'Missing credentials' });
    } catch (error: any) {
      expect(error.message).toBe('Vui lòng nhập đầy đủ email và mật khẩu.');
    }
  });

  it('throws clear Vietnamese UnauthorizedException when user is missing without missing-credentials info', () => {
    expect(() => guard.handleRequest(null, false, undefined)).toThrow(
      UnauthorizedException,
    );

    try {
      guard.handleRequest(null, false, undefined);
    } catch (error: any) {
      expect(error.message).toBe('Email hoặc mật khẩu không đúng!');
    }
  });

  it('rethrows original error and returns authenticated user when valid', () => {
    const customErr = new BadRequestException('Custom auth failure');
    expect(() => guard.handleRequest(customErr, null, null)).toThrow(
      customErr,
    );

    const user = { _id: 'u-1', email: 'user@talentpulse.vn' };
    expect(guard.handleRequest(null, user, null)).toBe(user);
  });
});
