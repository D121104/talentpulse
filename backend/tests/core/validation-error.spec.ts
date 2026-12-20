import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { LoginDto } from 'src/auth/dto/login.dto';
import { UpdateCandidateCareerProfileDto } from 'src/candidate-career-profile/dto/update-candidate-career-profile.dto';
import { createValidationException } from 'src/core/validation-error';
import { CreateUserDto } from 'src/users/dto/create-user.dto';

describe('global validation error response', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: createValidationException,
  });

  it('keeps server-owned fields forbidden without exposing class-validator internals', async () => {
    let exception: BadRequestException | undefined;
    try {
      await pipe.transform(
        {
          _id: 'server-owned-id',
          createdAt: 'server-owned-date',
          contentVersion: 1,
        },
        { type: 'body', metatype: UpdateCandidateCareerProfileDto },
      );
    } catch (error) {
      exception = error as BadRequestException;
    }

    if (!exception) throw new Error('Expected validation to fail');
    const response = exception.getResponse();
    expect(response).toMatchObject({
      message: 'Trường này không được phép cập nhật',
      errors: [
        { field: '_id', messages: ['Trường này không được phép cập nhật'] },
        {
          field: 'createdAt',
          messages: ['Trường này không được phép cập nhật'],
        },
      ],
    });
    expect(JSON.stringify(response)).not.toContain('should not exist');
    expect(JSON.stringify(response)).not.toContain('property _id');
  });

  it('returns clear Vietnamese field errors for missing and invalid values', async () => {
    await expect(
      pipe.transform(
        { contentVersion: 'not-a-number' },
        { type: 'body', metatype: UpdateCandidateCareerProfileDto },
      ),
    ).rejects.toMatchObject({
      response: {
        message: 'Phiên bản hồ sơ phải là số nguyên',
        errors: [
          {
            field: 'contentVersion',
            messages: expect.arrayContaining([
              'Phiên bản hồ sơ phải là số nguyên',
            ]),
          },
        ],
      },
    });

    await expect(
      pipe.transform(
        {},
        { type: 'body', metatype: UpdateCandidateCareerProfileDto },
      ),
    ).rejects.toMatchObject({
      response: {
        message: 'Phiên bản hồ sơ là bắt buộc',
        errors: [
          {
            field: 'contentVersion',
            messages: ['Phiên bản hồ sơ là bắt buộc'],
          },
        ],
      },
    });
  });

  it('preserves specific Vietnamese auth validation messages instead of generic minLength text', async () => {
    await expect(
      pipe.transform(
        { email: 'bad-email', password: '123' },
        { type: 'body', metatype: LoginDto },
      ),
    ).rejects.toMatchObject({
      response: {
        message: 'Email không hợp lệ. Mật khẩu phải có ít nhất 8 ký tự',
        errors: [
          { field: 'email', messages: ['Email không hợp lệ'] },
          { field: 'password', messages: ['Mật khẩu phải có ít nhất 8 ký tự'] },
        ],
      },
    });

    await expect(
      pipe.transform(
        { email: 'user@example.com', password: '123', name: '' },
        { type: 'body', metatype: CreateUserDto },
      ),
    ).rejects.toMatchObject({
      response: {
        errors: expect.arrayContaining([
          { field: 'password', messages: ['Mật khẩu phải có ít nhất 8 ký tự'] },
          { field: 'name', messages: ['Họ và tên không được để trống'] },
        ]),
      },
    });
  });
});
