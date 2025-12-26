const MailOtp = require('../models/MailOtp');
const sendEmail = require('../utils/sendEmail');
const { buildOtpEmail } = require('../utils/otpEmailTemplate');
const User = require('../models/User');
const Unit = require('../models/Unit');


// POST /api/send-mail-otp { email }
// Response patterns (all include ok boolean):
//  200 { ok:true, status:'sent', message, userId?, role?, expiresInSeconds, cooldownSeconds }
//  200 { ok:true, status:'verified', message:'Email already verified', userId, existing:true, approved, registrationCompleted }
//  200 { ok:true, status:'sentDev', devOtp, message }
//  429 { ok:false, status:'throttled', message, cooldownRemaining }
//  502 { ok:false, status:'error', code, message }


function generateOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit OTP
}

// POST /api/send-mail-otp
exports.sendMailOtp = async (req, res) => {
  try {
    let { email , changePassword} = req.body || {};
   let changePasswordFlag = changePassword || false;
    if (!email || typeof email !== 'string') return res.status(400).json({ ok: false, message: 'Email required.' });

    email = email.trim().toLowerCase().replace(/[\s]+/g, '').replace(/[\.,;:]+$/, '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ ok: false, message: 'Invalid email format.' });

    const existingOtp = await MailOtp.findOne({ email }).lean();
    const user = await User.findOne({ email });

    // Throttle: block if OTP sent <45s ago
    if (existingOtp) {
      const delta = Date.now() - new Date(existingOtp.createdAt).getTime();
      const cooldownMs = 45 * 1000;
      if (delta < cooldownMs) {
        return res.status(429).json({
          ok: false,
          status: 'throttled',
          message: `Please wait ${Math.ceil((cooldownMs - delta)/1000)}s before requesting another code.`,
          cooldownRemaining: Math.ceil((cooldownMs - delta)/1000)
        });
      }
    }

    // If user exists and has completed registration, don't issue a new OTP for a new registration.
    if (user && user.registrationCompleted && !changePasswordFlag) {
      return res.status(400).json({ ok: false, message: 'This email is already registered. Please log in.' });
    }

    if (user && user.isVerified && !changePasswordFlag) {
      return res.status(200).json({
        ok: true,
        status: 'verified',
        message: 'Email already verified.',
        role: user.activeRole,
        userId: user._id,
        approved: !!user.approved,
        existing: !!user.passwordHash,
        registrationCompleted: user.registrationCompleted !== false
      });
    }

    const otp = generateOtp();
    await MailOtp.findOneAndUpdate(
      { email },
      { email, otp, createdAt: new Date(), attempts: 0 },
      { upsert: true }
    );

    // Build email and send
    const html = buildOtpEmail({ code: otp, minutesValid: 10, supportEmail: process.env.EMAIL_FROM || "Streams of Joy Umuahia <Streamsofjoyu@gmail.com>" });
    await sendEmail(email, 'Your Streams of Joy Verification Code', html);

    // Dev bypass
    const expiresInSeconds = 600;
    if (process.env.ALLOW_FAKE_OTP === 'true' && process.env.NODE_ENV !== 'production') {
      return res.json({ ok: true, status: 'sentDev', message: 'OTP (dev) generated', devOtp: otp, userId: user?._id, role: user?.activeRole, expiresInSeconds });
    }

    return res.json({ ok: true, status: 'sent', message: 'OTP sent to email.', userId: user?._id, role: user?.activeRole, expiresInSeconds });
  } catch (err) {
    console.error('sendMailOtp error', err);
    return res.status(500).json({ ok: false, message: 'Failed to send OTP.' });
  }
};

// POST /api/verify-mail-otp
exports.verifyMailOtp = async (req, res) => {
  try {
    let { email, otp } = req.body || {};
    if (!email || !otp) return res.status(400).json({ ok: false, message: 'Email and OTP required.' });
    email = email.trim().toLowerCase();

    const record = await MailOtp.findOne({ email });
    if (!record) return res.status(400).json({ ok: false, message: 'No OTP found for this email.' });

    // OTP expiration 10min
    if ((Date.now() - new Date(record.createdAt).getTime()) / 60000 > 10) {
      await MailOtp.deleteOne({ _id: record._id });
      return res.status(400).json({ ok: false, message: 'OTP expired.' });
    }

    if (record.otp !== otp) {
      await MailOtp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
      return res.status(400).json({ ok: false, message: 'Invalid OTP.' });
    }

    await MailOtp.deleteOne({ _id: record._id });

    let user = await User.findOne({ email });
    if (!user) {
      const Org = require('../models/Organization');
      const Church = require('../models/Church');
      const org = await Org.findOne({ slug: 'streams-of-joy' });
      const church = await Church.findOne({ slug: 'soj-umuahia' });

      user = await User.create({
        email,
        firstName: 'Pending',
        surname: 'User',
        phone: 'PENDING_' + Date.now(),
        isVerified: true,
        approved: false,
        roles: [],
        activeRole: null,
        organization: org?._id,
        church: church?._id,
        churches: church?._id ? [church._id] : [],
        multi: false
      });
    }

    return res.json({ ok: true, message: 'Email verified.', userId: user._id, existing: !!user.passwordHash, approved: user.approved });
  } catch (err) {
    console.error('verifyMailOtp error', err);
    return res.status(500).json({ ok: false, message: 'Verification failed.' });
  }
};

// POST /api/auth/complete-regular { userId, firstName, surname, middleName, activeRole, unitsLed[], unitsMember[], gender, dob, occupation, employmentStatus, maritalStatus, password }
exports.completeRegularRegistration = async (req, res) => {
  try {
    const {
      userId, firstName, surname, middleName, activeRole,
      unitsLed = [], unitsMember = [], gender, dob, occupation,
      employmentStatus, maritalStatus, password, phone,
      ministryName, churchId, area
    } = req.body || {};
    if (!userId || !firstName || !surname || !activeRole || !password) {
      return res.status(400).json({ ok: false, message: 'Missing required fields' });
    }
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ ok: false, message: 'User not found' });
    if (user.passwordHash) return res.status(400).json({ ok: false, message: 'Already completed registration' });
  user.firstName = firstName;
    user.surname = surname;
    user.middleName = middleName || '';
    user.activeRole = activeRole;
    // roles assignment
    // Build roles with unit references where applicable
    const roleEntries = [];
    if (activeRole === 'UnitLeader') {
      if (unitsLed.length === 0) {
        // allow but warn via log
        console.warn('[completeRegularRegistration] UnitLeader with no unitsLed supplied', userId);
      }
      unitsLed.forEach(uId => roleEntries.push({ role: 'UnitLeader', unit: uId }));
      // Members list can also optionally be provided (dual membership)
      unitsMember.forEach(uId => roleEntries.push({ role: 'Member', unit: uId }));
    } else if (activeRole === 'Member') {
      // Plain member; allow multi-unit membership if provided
      if (unitsMember.length === 0) {
        console.warn('[completeRegularRegistration] Member with no unitsMember supplied', userId);
      }
      unitsMember.forEach(uId => roleEntries.push({ role: 'Member', unit: uId }));
    } else if (activeRole === 'MinistryAdmin') {
      if (!ministryName) {
        return res.status(400).json({ ok:false, message:'ministryName required for MinistryAdmin' });
      }
      // Church scope optional; if not supplied fallback to existing user.church
      const churchRef = churchId || user.church || null;
      roleEntries.push({ role: 'MinistryAdmin', church: churchRef, ministryName });
    } else if (activeRole === 'SuperAdmin') {
      // App-based SuperAdmin registration (single-church) – requires approval by a multi SuperAdmin
      // Ensure we don't already have a SuperAdmin role assigned
      const already = (user.roles||[]).some(r=>r.role==='SuperAdmin');
      if (!already) {
        roleEntries.push({ role: 'SuperAdmin' });
      }
      // Mark as pending for superadmin approval workflow
      user.superAdminPending = true;
      user.multi = false; // app registrants are never multi at creation
    }
    // Merge with any existing roles (should be empty at this stage)
    user.roles = (user.roles || []).concat(roleEntries);
    // profile extras
    user.profile = user.profile || {};
    if (gender) user.profile.gender = gender;
    if (dob) user.profile.dob = new Date(dob);
    if (occupation) user.profile.occupation = occupation;
    if (employmentStatus) user.profile.employmentStatus = employmentStatus;
    if (maritalStatus) user.profile.maritalStatus = maritalStatus;
    if (area) user.profile.area = area;
    // password
    user.passwordHash = await require('bcrypt').hash(password, 10);
    if (phone) {
      const existingPhone = await User.findOne({ phone: phone });
      if (existingPhone && existingPhone._id.toString() !== user._id.toString()) {
        return res.status(400).json({ ok:false, message:'Phone already in use' });
      }
      user.phone = phone; // assume normalization on client; reuse existing util if needed
    }
    // Attach default hierarchy if missing
    if (!user.organization || !user.church) {
      try {
        const Org = require('../models/Organization');
        const Church = require('../models/Church');
        const org = await Org.findOne({ slug: 'streams-of-joy' });
        const church = await Church.findOne({ slug: 'soj-umuahia' });
        if (org && !user.organization) user.organization = org._id;
        if (church && !user.church) user.church = church._id;
        if (church && !(user.churches||[]).some(c=>c.toString()===church._id.toString())) user.churches = [church._id];
      } catch (e) { /* non-fatal */ }
    }
    user.isVerified = true;
    user.approved = false; // must be approved by SuperAdmin or UnitLeader (if member)
  user.registrationCompleted = true;
  await user.save();

    // Update Unit documents to reflect leadership / membership
    const unitOps = [];
    unitsLed.forEach(uId => {
      unitOps.push(Unit.updateOne({ _id: uId }, { $addToSet: { leaders: user._id } }).exec());
    });
    unitsMember.forEach(uId => {
      unitOps.push(Unit.updateOne({ _id: uId }, { $addToSet: { members: user._id } }).exec());
    });
    if (unitOps.length) {
      try { await Promise.all(unitOps); } catch (e) { console.error('Unit linking failed', e.message); }
    }
    return res.json({ ok: true, userId: user._id, approved: user.approved, registrationCompleted: true, activeRole: user.activeRole });
  } catch (e) {
    console.error('completeRegularRegistration error', e);
    return res.status(500).json({ ok: false, message: 'Completion failed', error: e.message });
  }
};
