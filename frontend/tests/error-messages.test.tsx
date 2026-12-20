import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, authApi, extractApiError, parseApiErrorResponse } from '../src/lib/api';
import { employerApi } from '../src/lib/employerApi';
import LoginPage from '../src/pages/auth/LoginPage';
import RegisterPage from '../src/pages/auth/RegisterPage';
import { HrAccountTab } from '../src/pages/employer/tabs/HrAccountTab';
import { profileSaveErrorMessage } from '../src/pages/cv/CareerProfilePage';

const mockLogin = vi.fn();
const mockNavigate = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

const VI_DICT: Record<string, string> = {
  'auth.emailLabel': 'Địa chỉ Email',
  'auth.emailPlaceholder': 'you@example.com',
  'auth.passwordLabel': 'Mật khẩu',
  'auth.passwordPlaceholder': 'Nhập mật khẩu',
  'auth.passwordMinLength': 'Tối thiểu 8 ký tự',
  'auth.confirmPasswordLabel': 'Xác nhận mật khẩu',
  'auth.confirmPasswordPlaceholder': 'Nhập lại mật khẩu',
  'auth.nameLabel': 'Họ và tên',
  'auth.namePlaceholder': 'Nguyễn Văn A',
  'auth.signInBtn': 'Đăng nhập',
  'auth.signingIn': 'Đang đăng nhập...',
  'auth.createCandidateBtn': 'Tạo tài khoản Ứng viên',
  'auth.passwordMismatch': 'Xác nhận mật khẩu không khớp. Vui lòng kiểm tra lại.',
  'auth.loginErrorFallback': 'Không thể đăng nhập. Vui lòng kiểm tra lại thông tin.',
  'auth.registerErrorFallback': 'Không thể đăng ký. Vui lòng thử lại.',
  'employer.accountTab.newPassLabel': 'Mật khẩu mới',
  'employer.accountTab.confirmPassLabel': 'Xác nhận mật khẩu mới',
  'employer.accountTab.changePassBtn': 'Đổi mật khẩu',
  'employer.accountTab.saveProfileBtn': 'Lưu thông tin cá nhân',
};

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultOrOpts?: string | { defaultValue?: string }) =>
      VI_DICT[key] ??
      (typeof defaultOrOpts === 'string'
        ? defaultOrOpts
        : defaultOrOpts?.defaultValue ?? key),
    i18n: { resolvedLanguage: 'vi', language: 'vi' },
  }),
}));

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'hr-1', role: 'HR', email: 'hr@talentpulse.vn', name: 'Minh HR' },
    accessToken: 'token-123',
    status: 'authenticated',
    login: mockLogin,
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

vi.mock('../src/pages/auth/AuthLayout', () => ({
  AuthLayout: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

describe('Error extraction and user-facing validation messages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  describe('extractApiError & parseApiErrorResponse', () => {
    it('extracts field messages instead of returning generic validation message', () => {
      const extracted = extractApiError(
        {
          statusCode: 400,
          message: 'Dữ liệu gửi lên không hợp lệ',
          errors: [
            { field: 'password', messages: ['Mật khẩu phải có ít nhất 8 ký tự'] },
            { field: 'email', messages: ['Email không đúng định dạng'] },
          ],
        },
        400,
      );

      expect(extracted.message).toBe(
        'Mật khẩu phải có ít nhất 8 ký tự; Email không đúng định dạng',
      );
      expect(extracted.errors).toHaveLength(2);
    });

    it('deduplicates and summarizes more than 3 validation errors cleanly', () => {
      const extracted = extractApiError(
        {
          message: 'Dữ liệu gửi lên không hợp lệ',
          errors: [
            { field: 'a', messages: ['Lỗi 1', 'Lỗi 1'] },
            { field: 'b', messages: ['Lỗi 2'] },
            { field: 'c', messages: ['Lỗi 3'] },
            { field: 'd', messages: ['Lỗi 4'] },
          ],
        },
        400,
      );

      expect(extracted.message).toBe('Lỗi 1; Lỗi 2; Lỗi 3 (và 1 lỗi khác)');
    });

    it('translates raw English framework errors to clear Vietnamese', () => {
      expect(extractApiError({ message: 'Missing credentials' }, 400).message).toBe(
        'Vui lòng nhập đầy đủ email và mật khẩu.',
      );
      expect(extractApiError({ message: 'Unauthorized' }, 401).message).toBe(
        'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
      );
      expect(extractApiError({ message: 'Forbidden resource' }, 403).message).toBe(
        'Bạn không có quyền thực hiện thao tác này.',
      );
    });

    it('handles non-JSON proxy error responses gracefully without JSON parse crashes', async () => {
      const html502 = new Response('<html><body>Bad Gateway</body></html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      });

      const apiError = await parseApiErrorResponse(html502);
      expect(apiError).toBeInstanceOf(ApiError);
      expect(apiError.status).toBe(502);
      expect(apiError.message).toBe('Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.');
    });
  });

  describe('LoginPage validation & server errors', () => {
    it('validates email format and password length before calling login API', async () => {
      const { container } = render(
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>,
      );

      const form = container.querySelector('form')!;
      fireEvent.submit(form);
      expect(screen.getByText('Vui lòng nhập địa chỉ email.')).toBeTruthy();
      expect(mockLogin).not.toHaveBeenCalled();

      const emailInput = container.querySelector('input[type="email"]')!;
      const passInput = container.querySelector('input[type="password"]')!;

      fireEvent.change(emailInput, { target: { value: 'sai-dinh-dang' } });
      fireEvent.submit(form);
      expect(screen.getByText('Địa chỉ email không đúng định dạng.')).toBeTruthy();
      expect(mockLogin).not.toHaveBeenCalled();

      fireEvent.change(emailInput, { target: { value: 'user@talentpulse.vn' } });
      fireEvent.change(passInput, { target: { value: '12345' } });
      fireEvent.submit(form);
      expect(screen.getByText('Mật khẩu phải có ít nhất 8 ký tự.')).toBeTruthy();
      expect(mockLogin).not.toHaveBeenCalled();
    });

    it('displays specific ApiError message returned from server', async () => {
      mockLogin.mockRejectedValueOnce(new ApiError('Tài khoản đang bị khóa.', 403));

      const { container } = render(
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>,
      );

      fireEvent.change(container.querySelector('input[type="email"]')!, {
        target: { value: 'user@talentpulse.vn' },
      });
      fireEvent.change(container.querySelector('input[type="password"]')!, {
        target: { value: 'test123456' },
      });
      fireEvent.submit(container.querySelector('form')!);

      await waitFor(() => {
        expect(screen.getByText('Tài khoản đang bị khóa.')).toBeTruthy();
      });
    });
  });

  describe('RegisterPage client validation & trimmed submission', () => {
    it('validates name, email, password min length, and mismatch', async () => {
      const regSpy = vi.spyOn(authApi, 'register').mockResolvedValueOnce({} as any);

      const { container } = render(
        <MemoryRouter>
          <RegisterPage />
        </MemoryRouter>,
      );

      const form = container.querySelector('form')!;
      fireEvent.submit(form);
      expect(screen.getByText('Vui lòng nhập họ và tên.')).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), {
        target: { value: '  Nguyen Van A  ' },
      });
      fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
        target: { value: 'bad-email' },
      });
      fireEvent.submit(form);
      expect(screen.getByText('Địa chỉ email không đúng định dạng.')).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
        target: { value: 'a@talentpulse.vn' },
      });
      fireEvent.change(screen.getByPlaceholderText('Tối thiểu 8 ký tự'), {
        target: { value: '1234' },
      });
      fireEvent.submit(form);
      expect(screen.getByText('Mật khẩu phải có ít nhất 8 ký tự.')).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('Tối thiểu 8 ký tự'), {
        target: { value: 'test123456' },
      });
      fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), {
        target: { value: 'khac-nhau-123' },
      });
      fireEvent.submit(form);
      expect(
        screen.getByText('Xác nhận mật khẩu không khớp. Vui lòng kiểm tra lại.'),
      ).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), {
        target: { value: 'test123456' },
      });
      fireEvent.submit(form);

      await waitFor(() => {
        expect(regSpy).toHaveBeenCalledWith({
          name: 'Nguyen Van A',
          email: 'a@talentpulse.vn',
          password: 'test123456',
        });
      });
    });
  });

  describe('HrAccountTab password validation & toast messages', () => {
    it('shows actionable Vietnamese notices instead of translation label keys', async () => {
      const changePassSpy = vi
        .spyOn(employerApi, 'changeUserPassword')
        .mockResolvedValueOnce({} as any);

      const { container } = render(
        <HrAccountTab accessToken="token-123" onRefreshUser={vi.fn(async () => {})} />,
      );

      const forms = container.querySelectorAll('form');
      const passForm = forms[1]!;
      const [currentInput, newInput, confirmInput] = Array.from(
        passForm.querySelectorAll('input[type="password"]'),
      );

      fireEvent.submit(passForm);
      expect(mockToastInfo).toHaveBeenCalledWith('Vui lòng nhập mật khẩu hiện tại.');

      fireEvent.change(currentInput, { target: { value: 'oldpass123' } });
      fireEvent.change(newInput, { target: { value: '123' } });
      fireEvent.submit(passForm);
      expect(mockToastInfo).toHaveBeenCalledWith('Mật khẩu mới phải có ít nhất 6 ký tự.');

      fireEvent.change(newInput, { target: { value: 'newpass123' } });
      fireEvent.change(confirmInput, { target: { value: 'mismatch123' } });
      fireEvent.submit(passForm);
      expect(mockToastInfo).toHaveBeenCalledWith(
        'Xác nhận mật khẩu không khớp. Vui lòng kiểm tra lại.',
      );

      fireEvent.change(confirmInput, { target: { value: 'newpass123' } });
      fireEvent.submit(passForm);

      await waitFor(() => {
        expect(changePassSpy).toHaveBeenCalled();
        expect(mockToastSuccess).toHaveBeenCalledWith('Đổi mật khẩu thành công!');
      });
    });
  });

  describe('CareerProfilePage profileSaveErrorMessage', () => {
    it('preserves specific server validation errors and falls back when generic', () => {
      expect(
        profileSaveErrorMessage(
          new ApiError('Kinh nghiệm: Tên công ty không được để trống', 400),
        ),
      ).toBe('Kinh nghiệm: Tên công ty không được để trống');

      expect(
        profileSaveErrorMessage(
          new ApiError('Dữ liệu gửi lên không hợp lệ', 400),
        ),
      ).toBe('Một số thông tin trong hồ sơ chưa hợp lệ. Vui lòng kiểm tra lại các mục đã nhập.');

      expect(
        profileSaveErrorMessage(new ApiError('version conflict', 409)),
      ).toBe('Hồ sơ đã được cập nhật ở nơi khác. Hãy tải lại bản mới nhất trước khi lưu.');
    });
  });
});
