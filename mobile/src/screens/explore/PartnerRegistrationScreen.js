import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

export const PARTNERSHIP_INTEREST_OPTIONS = [
  {
    value: 'Retail Pharmacy / Chemist',
    label: 'Retail Pharmacy / Chemist',
    description: 'Standalone medical store or pharmacy chain seeking speciality supply.',
  },
  {
    value: 'Distributor / Wholesaler',
    label: 'Distributor / Wholesaler',
    description: 'Regional stockist, C&F agent, or pharmaceutical distributor.',
  },
  {
    value: 'Hospital / Clinic Supply',
    label: 'Hospital / Clinic Supply',
    description: 'Oncology center, hospital, or doctor clinic procurement.',
  },
  {
    value: 'Individual / Healthcare Associate',
    label: 'Individual / Healthcare Associate',
    description: 'Healthcare entrepreneur, franchise applicant, or patient coordinator.',
  },
  {
    value: 'Logistics / Other Business',
    label: 'Logistics / Other Business',
    description: 'Cold-chain delivery partner, diagnostic lab, or corporate partner.',
  },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function PartnerRegistrationScreen({ navigation }) {
  const canGoBack = navigation?.canGoBack?.() ?? false;

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [partnershipInterest, setPartnershipInterest] = useState(PARTNERSHIP_INTEREST_OPTIONS[0].value);
  const [businessDetails, setBusinessDetails] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState('');

  const clearError = (field) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (name.trim().length < 2) nextErrors.name = 'Please enter your full name (at least 2 characters).';

    const digits = phone.replace(/\D/g, '');
    if (!phone.trim() || digits.length < 7 || digits.length > 15) {
      nextErrors.phone = 'Please enter a valid 7 to 15 digit contact number.';
    }

    if (!email.trim() || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (location.trim().length < 2) {
      nextErrors.location = 'Please enter your city, state, or operating location.';
    }

    if (businessDetails.trim().length < 10) {
      nextErrors.businessDetails = 'Please share brief business details (at least 10 characters).';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) {
      AlertService.show({
        type: 'warning',
        title: 'Incomplete Details',
        message: 'Please fix the highlighted fields before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/partners', {
        name: name.trim(),
        companyName: companyName.trim() || undefined,
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        location: location.trim(),
        partnershipInterest,
        businessDetails: businessDetails.trim(),
      });

      if (res.data?.success) {
        const refCode = res.data?.data?.applicationCode || '';
        setSubmittedRef(refCode);
        setName('');
        setCompanyName('');
        setPhone('');
        setEmail('');
        setLocation('');
        setPartnershipInterest(PARTNERSHIP_INTEREST_OPTIONS[0].value);
        setBusinessDetails('');
        setErrors({});

        AlertService.show({
          type: 'success',
          title: 'Application Submitted',
          message: `Thank you! Your partner inquiry${refCode ? ` (${refCode})` : ''} has been received. Our team will reach out within 1–2 business days.`,
        });
      } else {
        AlertService.show({
          type: 'error',
          title: 'Submission Error',
          message: res.data?.message || 'Unable to submit application.',
        });
      }
    } catch (err) {
      const msg = err?.response?.data?.message || 'Network error while submitting application.';
      if (err?.response?.data?.errors) {
        setErrors(err.response.data.errors);
      }
      AlertService.show({
        type: 'error',
        title: 'Submission Failed',
        message: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        {canGoBack ? (
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={rs(22)} color="#0F172A" />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerIconBadge}>
            <Ionicons name="business-outline" size={rs(18)} color="#1F5C52" />
          </View>
        )}
        <Text style={styles.headerTitle}>Partner With DoseBox</Text>
        <View style={{ width: rs(32) }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Intro Hero */}
          <View style={styles.heroCard}>
            <View style={styles.heroPill}>
              <Ionicons name="shield-checkmark" size={rs(13)} color="#CCFBF1" />
              <Text style={styles.heroPillText}>DOSEBOX PARTNER NETWORK</Text>
            </View>
            <Text style={styles.heroTitle}>Grow With India&apos;s Speciality Pharmacy Network</Text>
            <Text style={styles.heroSub}>
              Open to pharmacies, wholesalers, hospitals, clinics, and individual healthcare collaborators. Enjoy WHO-GMP sourcing, 2–8°C cold-chain logistics, and dedicated partner support.
            </Text>
          </View>

          {/* Key Benefits */}
          <View style={styles.benefitsGrid}>
            <View style={styles.benefitBox}>
              <Ionicons name="checkmark-done-circle" size={rs(20)} color="#0D9488" />
              <Text style={styles.benefitTitle}>Verified Supply</Text>
              <Text style={styles.benefitDesc}>100% genuine medicines with GST &amp; batch compliance.</Text>
            </View>
            <View style={styles.benefitBox}>
              <Ionicons name="snow" size={rs(20)} color="#0284C7" />
              <Text style={styles.benefitTitle}>Cold-Chain Ready</Text>
              <Text style={styles.benefitDesc}>Validated 2–8°C thermal logistics pan-India.</Text>
            </View>
            <View style={styles.benefitBox}>
              <Ionicons name="trending-up" size={rs(20)} color="#D97706" />
              <Text style={styles.benefitTitle}>Partner Margins</Text>
              <Text style={styles.benefitDesc}>Institutional rates and priority allocation.</Text>
            </View>
            <View style={styles.benefitBox}>
              <Ionicons name="people" size={rs(20)} color="#6366F1" />
              <Text style={styles.benefitTitle}>Fast Onboarding</Text>
              <Text style={styles.benefitDesc}>Quick admin team review in 1–2 business days.</Text>
            </View>
          </View>

          {/* Confirmation Banner */}
          {submittedRef ? (
            <View style={styles.successBanner}>
              <Ionicons name="checkmark-circle" size={rs(24)} color="#059669" />
              <View style={{ flex: 1 }}>
                <Text style={styles.successTitle}>Application Submitted Successfully</Text>
                <Text style={styles.successSub}>Reference ID: {submittedRef}</Text>
              </View>
            </View>
          ) : null}

          {/* Registration Form */}
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Partner Registration Form</Text>
            <Text style={styles.formSubtitle}>Fill in your details below to apply as a partner.</Text>

            {/* Full Name */}
            <Text style={styles.label}>Full Name <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={[styles.input, errors.name && styles.inputErr]}
              value={name}
              onChangeText={(txt) => { setName(txt); clearError('name'); }}
              placeholder="Enter your full name"
              placeholderTextColor="#94A3B8"
            />
            {errors.name ? <Text style={styles.errText}>{errors.name}</Text> : null}

            {/* Company Name */}
            <Text style={styles.label}>Company / Store Name <Text style={styles.opt}>(If applicable)</Text></Text>
            <TextInput
              style={styles.input}
              value={companyName}
              onChangeText={setCompanyName}
              placeholder="e.g., MedCare Pharma Distributors Pvt. Ltd."
              placeholderTextColor="#94A3B8"
            />

            {/* Contact Number */}
            <Text style={styles.label}>Contact Number <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={[styles.input, errors.phone && styles.inputErr]}
              value={phone}
              onChangeText={(txt) => { setPhone(txt); clearError('phone'); }}
              placeholder="+91 98XXXXXXXX"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
            {errors.phone ? <Text style={styles.errText}>{errors.phone}</Text> : null}

            {/* Email */}
            <Text style={styles.label}>Email Address <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={[styles.input, errors.email && styles.inputErr]}
              value={email}
              onChangeText={(txt) => { setEmail(txt); clearError('email'); }}
              placeholder="name@company.com"
              placeholderTextColor="#94A3B8"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {errors.email ? <Text style={styles.errText}>{errors.email}</Text> : null}

            {/* Location */}
            <Text style={styles.label}>Location <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={[styles.input, errors.location && styles.inputErr]}
              value={location}
              onChangeText={(txt) => { setLocation(txt); clearError('location'); }}
              placeholder="City & State (e.g., Mumbai, Maharashtra)"
              placeholderTextColor="#94A3B8"
            />
            {errors.location ? <Text style={styles.errText}>{errors.location}</Text> : null}

            {/* Partnership Interest */}
            <Text style={styles.label}>Partnership Interest <Text style={styles.req}>*</Text></Text>
            <View style={{ gap: rv(8), marginBottom: rv(6) }}>
              {PARTNERSHIP_INTEREST_OPTIONS.map((opt) => {
                const active = partnershipInterest === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.radioCard, active && styles.radioCardActive]}
                    onPress={() => setPartnershipInterest(opt.value)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={rs(18)}
                      color={active ? '#0D9488' : '#94A3B8'}
                      style={{ marginTop: 2 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.radioLabel, active && { color: '#0F766E' }]}>{opt.label}</Text>
                      <Text style={styles.radioDesc}>{opt.description}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Business Details */}
            <Text style={styles.label}>Business &amp; Partnership Details <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={[styles.input, styles.textArea, errors.businessDetails && styles.inputErr]}
              value={businessDetails}
              onChangeText={(txt) => { setBusinessDetails(txt); clearError('businessDetails'); }}
              placeholder="Share your pharmacy/distribution profile, Drug License or GST status, or how you'd like to partner..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={4}
            />
            {errors.businessDetails ? <Text style={styles.errText}>{errors.businessDetails}</Text> : null}

            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="paper-plane" size={rs(16)} color="#FFFFFF" />
                  <Text style={styles.submitBtnText}>Submit Partner Application</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: spacing.md,
    paddingVertical: rv(14),
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: rs(6) },
  headerIconBadge: {
    width: rs(32),
    height: rs(32),
    borderRadius: rs(10),
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  scrollContent: { padding: spacing.md, paddingBottom: rv(110) },
  heroCard: {
    backgroundColor: '#134E4A',
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: rv(16),
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: rs(10),
    paddingVertical: rv(4),
    borderRadius: radius.full,
    marginBottom: rv(10),
  },
  heroPillText: { fontSize: rm(10), fontWeight: '800', color: '#CCFBF1', letterSpacing: 0.6 },
  heroTitle: { fontSize: rm(20), fontWeight: '800', color: '#FFFFFF', lineHeight: rm(26), marginBottom: rv(8) },
  heroSub: { fontSize: rm(13), color: '#CCFBF1', lineHeight: rm(19) },
  benefitsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: rv(10),
    marginBottom: rv(18),
  },
  benefitBox: {
    width: '48.2%',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  benefitTitle: { fontSize: rm(13.5), fontWeight: '700', color: '#0F172A', marginTop: rv(6), marginBottom: rv(2) },
  benefitDesc: { fontSize: rm(11.5), color: '#64748B', lineHeight: rm(16) },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: rv(16),
  },
  successTitle: { fontSize: rm(14), fontWeight: '800', color: '#065F46' },
  successSub: { fontSize: rm(12), fontWeight: '700', color: '#047857', marginTop: 2 },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  formTitle: { fontSize: rm(18), fontWeight: '800', color: '#0F172A' },
  formSubtitle: { fontSize: rm(12.5), color: '#64748B', marginTop: rv(2), marginBottom: rv(12) },
  label: { fontSize: rm(13), fontWeight: '700', color: '#1E293B', marginTop: rv(12), marginBottom: rv(6) },
  req: { color: '#E11D48' },
  opt: { color: '#94A3B8', fontWeight: '500', fontSize: rm(12) },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: rv(11),
    fontSize: rm(14.5),
    color: '#0F172A',
  },
  inputErr: { borderColor: '#E11D48', backgroundColor: '#FFF1F2' },
  textArea: { minHeight: rv(96), textAlignVertical: 'top' },
  errText: { fontSize: rm(11.5), color: '#E11D48', fontWeight: '600', marginTop: rv(4) },
  radioCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: rs(10),
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  radioCardActive: {
    borderColor: '#0D9488',
    backgroundColor: '#F0FDFA',
  },
  radioLabel: { fontSize: rm(13.5), fontWeight: '700', color: '#0F172A' },
  radioDesc: { fontSize: rm(11.5), color: '#64748B', marginTop: 2, lineHeight: rm(16) },
  submitBtn: {
    marginTop: rv(20),
    backgroundColor: '#0D9488',
    borderRadius: radius.md,
    paddingVertical: rv(14),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnText: { fontSize: rm(15), fontWeight: '800', color: '#FFFFFF' },
});
