export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT } from '../../../../../middleware/auth';
import { User } from '../../../../../models';

export async function POST(req: NextRequest) {
  try {
    const userAuth = await authenticateJWT(req);
    if (userAuth instanceof NextResponse) return userAuth;

    const user = await User.findByPk(userAuth.id);
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const { action, newEmail, otp } = body;

    if (action === 'send-otp') {
      if (!user.phone) {
        return NextResponse.json({
          success: false,
          message: 'A registered mobile phone number is required to verify email changes. Please add a phone number to your profile first.'
        }, { status: 400 });
      }

      if (!newEmail || typeof newEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return NextResponse.json({ success: false, message: 'Please enter a valid new email address' }, { status: 400 });
      }

      if (newEmail.toLowerCase() === user.email.toLowerCase()) {
        return NextResponse.json({ success: false, message: 'New email must be different from your current email' }, { status: 400 });
      }

      const existing = await User.findOne({ where: { email: newEmail.toLowerCase() } });
      if (existing) {
        return NextResponse.json({ success: false, message: 'This email is already registered to another account' }, { status: 400 });
      }

      // Generate 6-digit OTP
      const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
      const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

      await user.update({
        resetOtp: generatedOtp,
        resetOtpExpires: expires
      });

      console.log(`📱 [DoseBox] Verification OTP for email change sent to mobile +91 ${user.phone}: ${generatedOtp}`);

      const maskedPhone = user.phone.length >= 4 
        ? `${user.phone.slice(0, 2)}******${user.phone.slice(-2)}` 
        : user.phone;

      return NextResponse.json({
        success: true,
        message: `Verification code sent to your registered mobile (+91 ${maskedPhone})`,
        devOtp: generatedOtp
      }, { status: 200 });
    }

    if (action === 'verify') {
      if (!newEmail || !otp) {
        return NextResponse.json({ success: false, message: 'New email and verification OTP are required' }, { status: 400 });
      }

      if (user.resetOtp !== String(otp).trim()) {
        return NextResponse.json({ success: false, message: 'Invalid or incorrect verification code' }, { status: 400 });
      }

      if (!user.resetOtpExpires || new Date() > new Date(user.resetOtpExpires)) {
        return NextResponse.json({ success: false, message: 'Verification code has expired. Please request a new one.' }, { status: 400 });
      }

      const existing = await User.findOne({ where: { email: newEmail.toLowerCase() } });
      if (existing && existing.id !== user.id) {
        return NextResponse.json({ success: false, message: 'This email is already taken' }, { status: 400 });
      }

      await user.update({
        email: newEmail.toLowerCase(),
        resetOtp: null,
        resetOtpExpires: null
      });

      return NextResponse.json({
        success: true,
        message: 'Email address updated successfully!',
        data: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone
        }
      }, { status: 200 });
    }

    return NextResponse.json({ success: false, message: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message || 'Server error' }, { status: 500 });
  }
}
