import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { OtpsService } from './otps.service';
import { CreateOtpDto } from './dto/create-otp.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/decorator/customize';

@Controller('otps')
@ApiTags('OTPs Controller')
@UseGuards(ThrottlerGuard)
export class OtpsController {
  constructor(private readonly otpsService: OtpsService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send an OTP for password reset' })
  @Post()
  create(@Body() createOtpDto: CreateOtpDto) {
    return this.otpsService.create(createOtpDto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify an OTP token' })
  @Post('verify-otp')
  checkToken(@Body() body: { otp: string }) {
    return this.otpsService.checkToken(body.otp);
  }
}
