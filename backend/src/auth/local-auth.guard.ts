import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  handleRequest(err: any, user: any, info: any) {
    if (err) {
      throw err;
    }
    if (!user) {
      if (
        info?.message === 'Missing credentials' ||
        info?.message === 'Missing credentials!'
      ) {
        throw new BadRequestException(
          'Vui lòng nhập đầy đủ email và mật khẩu.',
        );
      }
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng!');
    }
    return user;
  }
}
