import React, { useState, useRef } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import api from '../../services/api';
import { AlertService } from '../../services/AlertService';
import { rs, rv, rm, spacing, radius } from '../../utils/responsive';

export const PARTNERSHIP_INTEREST_OPTIONS = [
  {
    value: 'Retail Pharmacy / Chemist',
    label: 'Retail Pharmacy / Chemist',
    description: 'Standalone medical store or pharmacy chain seeking speciality supply.',
    icon: 'storefront-outline',
  },
  {
    value: 'Distributor / Wholesaler',
    label: 'Distributor / Wholesaler',
    description: 'Regional stockist, C&F agent, or pharmaceutical distributor.',
    icon: 'cube-outline',
  },
  {
    value: 'Hospital / Clinic Supply',
    label: 'Hospital / Clinic Supply',
    description: 'Oncology center, hospital, or doctor clinic procurement.',
    icon: 'medkit-outline',
  },
  {
    value: 'Individual / Healthcare Associate',
    label: 'Individual / Healthcare Associate',
    description: 'Healthcare entrepreneur, franchise applicant, or patient coordinator.',
    icon: 'person-add-outline',
  },
  {
    value: 'Logistics / Other Business',
    label: 'Logistics / Other Business',
    description: 'Cold-chain delivery partner, diagnostic lab, or corporate partner.',
    icon: 'snow-outline',
  },
];

const BENEFITS = [
  {
    icon: 'shield-checkmark-outline',
    color: '#0D9488',
    bg: '#CCFBF1',
    title: 'WHO-GMP Verified',
    desc: '100% genuine medicines with GST & batch compliance.',
  },
  {
    icon: 'snow-outline',
    color: '#0284C7',
    bg: '#E0F2FE',
    title: '2–8°C Cold Chain',
    desc: 'Validated thermal logistics across India.',
  },
  {
    icon: 'trending-up-outline',
    color: '#D97706',
    bg: '#FEF3C7',
    title: 'Partner Margins',
    desc: 'Institutional rates & priority stock allocation.',
  },
  {
    icon: 'flash-outline',
    color: '#6366F1',
    bg: '#EEF2FF',
    title: 'Fast Onboarding',
    desc: 'Direct partnerships review in 1–2 business days.',
  },
];

const ONBOARDING_STEPS = [
  { num: '1', title: 'Apply Online', sub: 'Under 2 mins' },
  { num: '2', title: 'Team Review', sub: '1–2 biz days' },
  { num: '3', title: 'Start Sourcing', sub: 'Pan-India supply' },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const C = {
  brandDark: '#134E4A',
  brand: '#1F5C52',
  accent: '#0D9488',
  accentSoft: '#F0FDFA',
  accentBorder: '#99F6E4',
  bg: '#F4F7F9',
  card: '#FFFFFF',
  text: '#0F172A',
  textSub: '#475569',
  muted: '#64748B',
  border: '#E2E8F0',
  inputBg: '#F8FAFC',
  inputBorder: '#CBD5E1',
  danger: '#E11D48',
  dangerBg: '#FFF1F2',
};

export default function PartnerRegistrationScreen({ navigation }) {
  const canGoBack = navigation?.canGoBack?.() ?? false;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isTabletLayout = width >= 768;

  const scrollRef = useRef(null);
  const [formSectionY, setFormSectionY] = useState(0);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [partnershipInterest, setPartnershipInterest] = useState(PARTNERSHIP_INTEREST_OPTIONS[0].value);
  const [businessDetails, setBusinessDetails] = useState('');
  const [focusedField, setFocusedField] = useState(null);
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

  const scrollToForm = () => {
    if (scrollRef.current && formSectionY > 0) {
      scrollRef.current.scrollTo({ y: Math.max(0, formSectionY - rv(12)), animated: true });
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
        const refCode = res.data?.data?.applicationCode || 'SUBMITTED';
        setSubmittedRef(refCode);
        setName('');
        setCompanyName('');
        setPhone('');
        setEmail('');
        setLocation('');
        setPartnershipInterest(PARTNERSHIP_INTEREST_OPTIONS[0].value);
        setBusinessDetails('');
        setErrors({});

        scrollRef.current?.scrollTo({ y: 0, animated: true });

        AlertService.show({
          type: 'success',
          title: 'Application Submitted',
          message: `Thank you! Your partner inquiry${refCode && refCode !== 'SUBMITTED' ? ` (${refCode})` : ''} has been received. Our team will reach out within 1–2 business days.`,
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

  const detailLen = businessDetails.trim().length;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Clean Top Bar */}
      <View style={styles.header}>
        {canGoBack ? (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={rs(20)} color={C.text} />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerIconBadge}>
            <Ionicons name="briefcase-outline" size={rs(18)} color={C.brand} />
          </View>
        )}

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>Partner With DoseBox</Text>
          <Text style={styles.headerSub} numberOfLines={1}>B2B &amp; Healthcare Collaborations</Text>
        </View>

        <TouchableOpacity
          style={styles.headerJumpPill}
          onPress={scrollToForm}
          activeOpacity={0.8}
        >
          <Text style={styles.headerJumpText}>Apply</Text>
          <Ionicons name="arrow-down" size={rs(12)} color={C.brand} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, rv(24)) + rv(84) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.contentInner, isTabletLayout && styles.contentInnerTablet]}>
            {/* Confirmation Banner (Shown immediately at top after submission) */}
            {submittedRef ? (
              <View style={styles.successBanner}>
                <View style={styles.successIconWrap}>
                  <Ionicons name="checkmark-circle" size={rs(24)} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.successTitle}>Partner Application Received</Text>
                  <Text style={styles.successDesc}>
                    Our partnerships team will review your inquiry and connect within 1–2 business days.
                  </Text>
                  {submittedRef !== 'SUBMITTED' ? (
                    <View style={styles.refBadge}>
                      <Text style={styles.refBadgeLabel}>Ref ID:</Text>
                      <Text style={styles.refBadgeCode}>{submittedRef}</Text>
                    </View>
                  ) : null}
                </View>
                <TouchableOpacity
                  onPress={() => setSubmittedRef('')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={rs(18)} color="#047857" />
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Elevated Hero Card */}
            <View style={styles.heroCard}>
              <View style={styles.heroGlowTop} />
              <View style={styles.heroGlowBottom} />

              <View style={styles.heroTopRow}>
                <View style={styles.heroPill}>
                  <Ionicons name="shield-checkmark" size={rs(12)} color="#CCFBF1" />
                  <Text style={styles.heroPillText}>DOSEBOX PARTNER NETWORK</Text>
                </View>
              </View>

              <Text style={styles.heroTitle}>
                Grow With India&apos;s Speciality Pharmacy Network
              </Text>
              <Text style={styles.heroSub}>
                Built for pharmacies, regional wholesalers, oncology centers, clinics, and healthcare associates.
              </Text>

              {/* Trust Metric Strip inside Hero */}
              <View style={styles.heroStatsBar}>
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>WHO-GMP</Text>
                  <Text style={styles.heroStatLbl}>Direct Sourcing</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>2–8°C</Text>
                  <Text style={styles.heroStatLbl}>Cold Chain</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>1–2 Days</Text>
                  <Text style={styles.heroStatLbl}>Team Review</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.heroCtaBtn}
                onPress={scrollToForm}
                activeOpacity={0.85}
              >
                <Text style={styles.heroCtaText}>Start Partner Application</Text>
                <Ionicons name="arrow-forward" size={rs(15)} color={C.brandDark} />
              </TouchableOpacity>
            </View>

            {/* Key Benefits Grid */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeading}>Why Partner With Us</Text>
              <Text style={styles.sectionTag}>4 Key Pillars</Text>
            </View>
            <View style={styles.benefitsGrid}>
              {BENEFITS.map((b) => (
                <View
                  key={b.title}
                  style={[styles.benefitBox, isTabletLayout && styles.benefitBoxTablet]}
                >
                  <View style={[styles.benefitIconBox, { backgroundColor: b.bg }]}>
                    <Ionicons name={b.icon} size={rs(18)} color={b.color} />
                  </View>
                  <Text style={styles.benefitTitle}>{b.title}</Text>
                  <Text style={styles.benefitDesc}>{b.desc}</Text>
                </View>
              ))}
            </View>

            {/* 3-Step Onboarding Strip */}
            <View style={styles.stepsCard}>
              <View style={styles.stepsHeader}>
                <Ionicons name="git-branch-outline" size={rs(15)} color={C.brand} />
                <Text style={styles.stepsHeaderTitle}>How Onboarding Works</Text>
              </View>
              <View style={styles.stepsRow}>
                {ONBOARDING_STEPS.map((step, idx) => (
                  <React.Fragment key={step.num}>
                    <View style={styles.stepItem}>
                      <View style={styles.stepNumCircle}>
                        <Text style={styles.stepNumText}>{step.num}</Text>
                      </View>
                      <Text style={styles.stepTitle} numberOfLines={1}>{step.title}</Text>
                      <Text style={styles.stepSub} numberOfLines={1}>{step.sub}</Text>
                    </View>
                    {idx < ONBOARDING_STEPS.length - 1 ? (
                      <Ionicons
                        name="chevron-forward"
                        size={rs(14)}
                        color="#94A3B8"
                        style={{ marginTop: rv(8) }}
                      />
                    ) : null}
                  </React.Fragment>
                ))}
              </View>
            </View>

            {/* Registration Form Card */}
            <View
              style={styles.formCard}
              onLayout={(e) => setFormSectionY(e.nativeEvent.layout.y)}
            >
              <View style={styles.formHeaderRow}>
                <View style={styles.formHeaderBadge}>
                  <Ionicons name="document-text-outline" size={rs(16)} color={C.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formTitle}>Partner Registration</Text>
                  <Text style={styles.formSubtitle}>
                    Complete your profile below. Fields with <Text style={styles.req}>*</Text> are required.
                  </Text>
                </View>
              </View>

              {/* Step A: Contact & Organization */}
              <View style={styles.formGroupHeader}>
                <Text style={styles.formGroupTitle}>1. CONTACT &amp; ORGANIZATION</Text>
              </View>

              <View style={isTabletLayout ? styles.twoColRow : undefined}>
                <View style={isTabletLayout ? styles.colHalf : undefined}>
                  <Text style={styles.label}>
                    Full Name <Text style={styles.req}>*</Text>
                  </Text>
                  <View
                    style={[
                      styles.inputWrap,
                      focusedField === 'name' && styles.inputWrapFocused,
                      errors.name && styles.inputWrapErr,
                    ]}
                  >
                    <Ionicons
                      name="person-outline"
                      size={rs(17)}
                      color={errors.name ? C.danger : focusedField === 'name' ? C.accent : C.muted}
                    />
                    <TextInput
                      style={styles.inputField}
                      value={name}
                      onFocus={() => setFocusedField('name')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(txt) => {
                        setName(txt);
                        clearError('name');
                      }}
                      placeholder="Enter your full name"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                  {errors.name ? <Text style={styles.errText}>{errors.name}</Text> : null}
                </View>

                <View style={isTabletLayout ? styles.colHalf : undefined}>
                  <Text style={styles.label}>
                    Company / Store Name <Text style={styles.opt}>(Optional)</Text>
                  </Text>
                  <View
                    style={[
                      styles.inputWrap,
                      focusedField === 'companyName' && styles.inputWrapFocused,
                    ]}
                  >
                    <Ionicons
                      name="business-outline"
                      size={rs(17)}
                      color={focusedField === 'companyName' ? C.accent : C.muted}
                    />
                    <TextInput
                      style={styles.inputField}
                      value={companyName}
                      onFocus={() => setFocusedField('companyName')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={setCompanyName}
                      placeholder="e.g., MedCare Distributors"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </View>
              </View>

              <View style={isTabletLayout ? styles.twoColRow : undefined}>
                <View style={isTabletLayout ? styles.colHalf : undefined}>
                  <Text style={styles.label}>
                    Contact Number <Text style={styles.req}>*</Text>
                  </Text>
                  <View
                    style={[
                      styles.inputWrap,
                      focusedField === 'phone' && styles.inputWrapFocused,
                      errors.phone && styles.inputWrapErr,
                    ]}
                  >
                    <Ionicons
                      name="call-outline"
                      size={rs(17)}
                      color={errors.phone ? C.danger : focusedField === 'phone' ? C.accent : C.muted}
                    />
                    <TextInput
                      style={styles.inputField}
                      value={phone}
                      onFocus={() => setFocusedField('phone')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(txt) => {
                        setPhone(txt);
                        clearError('phone');
                      }}
                      placeholder="+91 98XXXXXXXX"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                    />
                  </View>
                  {errors.phone ? <Text style={styles.errText}>{errors.phone}</Text> : null}
                </View>

                <View style={isTabletLayout ? styles.colHalf : undefined}>
                  <Text style={styles.label}>
                    Email Address <Text style={styles.req}>*</Text>
                  </Text>
                  <View
                    style={[
                      styles.inputWrap,
                      focusedField === 'email' && styles.inputWrapFocused,
                      errors.email && styles.inputWrapErr,
                    ]}
                  >
                    <Ionicons
                      name="mail-outline"
                      size={rs(17)}
                      color={errors.email ? C.danger : focusedField === 'email' ? C.accent : C.muted}
                    />
                    <TextInput
                      style={styles.inputField}
                      value={email}
                      onFocus={() => setFocusedField('email')}
                      onBlur={() => setFocusedField(null)}
                      onChangeText={(txt) => {
                        setEmail(txt);
                        clearError('email');
                      }}
                      placeholder="name@company.com"
                      placeholderTextColor="#94A3B8"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                  {errors.email ? <Text style={styles.errText}>{errors.email}</Text> : null}
                </View>
              </View>

              <Text style={styles.label}>
                Operating Location <Text style={styles.req}>*</Text>
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'location' && styles.inputWrapFocused,
                  errors.location && styles.inputWrapErr,
                ]}
              >
                <Ionicons
                  name="location-outline"
                  size={rs(17)}
                  color={errors.location ? C.danger : focusedField === 'location' ? C.accent : C.muted}
                />
                <TextInput
                  style={styles.inputField}
                  value={location}
                  onFocus={() => setFocusedField('location')}
                  onBlur={() => setFocusedField(null)}
                  onChangeText={(txt) => {
                    setLocation(txt);
                    clearError('location');
                  }}
                  placeholder="City & State (e.g., Mumbai, Maharashtra)"
                  placeholderTextColor="#94A3B8"
                />
              </View>
              {errors.location ? <Text style={styles.errText}>{errors.location}</Text> : null}

              {/* Step B: Partnership Role */}
              <View style={[styles.formGroupHeader, { marginTop: rv(20) }]}>
                <Text style={styles.formGroupTitle}>2. PARTNERSHIP TYPE</Text>
              </View>
              <Text style={[styles.label, { marginTop: rv(4) }]}>
                Select Your Interest <Text style={styles.req}>*</Text>
              </Text>

              <View style={{ gap: rv(8), marginBottom: rv(4) }}>
                {PARTNERSHIP_INTEREST_OPTIONS.map((opt) => {
                  const active = partnershipInterest === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[styles.roleCard, active && styles.roleCardActive]}
                      onPress={() => setPartnershipInterest(opt.value)}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.roleIconBox, active && styles.roleIconBoxActive]}>
                        <Ionicons
                          name={opt.icon || 'briefcase-outline'}
                          size={rs(18)}
                          color={active ? '#FFFFFF' : C.brand}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.roleLabel, active && { color: C.brandDark }]}>
                          {opt.label}
                        </Text>
                        <Text style={styles.roleDesc}>{opt.description}</Text>
                      </View>
                      <Ionicons
                        name={active ? 'checkmark-circle' : 'ellipse-outline'}
                        size={rs(20)}
                        color={active ? C.accent : '#CBD5E1'}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Step C: Business Details */}
              <View style={[styles.formGroupHeader, { marginTop: rv(20) }]}>
                <Text style={styles.formGroupTitle}>3. BUSINESS OVERVIEW</Text>
              </View>

              <View style={styles.labelRow}>
                <Text style={[styles.label, { marginTop: rv(4), marginBottom: 0 }]}>
                  Business &amp; Partnership Details <Text style={styles.req}>*</Text>
                </Text>
                <Text
                  style={[
                    styles.charCount,
                    detailLen >= 10 && { color: '#059669' },
                  ]}
                >
                  {detailLen >= 10 ? `${detailLen} chars` : `${detailLen}/10 min`}
                </Text>
              </View>

              <View
                style={[
                  styles.textAreaWrap,
                  focusedField === 'businessDetails' && styles.inputWrapFocused,
                  errors.businessDetails && styles.inputWrapErr,
                ]}
              >
                <TextInput
                  style={styles.textAreaField}
                  value={businessDetails}
                  onFocus={() => setFocusedField('businessDetails')}
                  onBlur={() => setFocusedField(null)}
                  onChangeText={(txt) => {
                    setBusinessDetails(txt);
                    clearError('businessDetails');
                  }}
                  placeholder="Share your pharmacy/distribution profile, Drug License or GST status, or how you'd like to collaborate with DoseBox..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  numberOfLines={4}
                />
              </View>
              {errors.businessDetails ? (
                <Text style={styles.errText}>{errors.businessDetails}</Text>
              ) : null}

              {/* Submit Button */}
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
                    <Ionicons name="paper-plane-outline" size={rs(17)} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>Submit Partner Application</Text>
                  </>
                )}
              </TouchableOpacity>

              <View style={styles.trustFootnote}>
                <Ionicons name="lock-closed-outline" size={rs(13)} color={C.muted} />
                <Text style={styles.trustFootnoteText}>
                  Reviewed confidentially by the DoseBox Partnerships Team
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: C.card,
    paddingHorizontal: spacing.md,
    paddingVertical: rv(12),
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    gap: rs(10),
  },
  backBtn: {
    width: rs(36),
    height: rs(36),
    borderRadius: rs(10),
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconBadge: {
    width: rs(36),
    height: rs(36),
    borderRadius: rs(10),
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: rm(16.5), fontWeight: '800', color: C.text },
  headerSub: { fontSize: rm(11), fontWeight: '500', color: C.muted, marginTop: 1 },
  headerJumpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(4),
    paddingHorizontal: rs(11),
    paddingVertical: rv(6),
    borderRadius: radius.full,
    backgroundColor: '#EAF4F2',
    borderWidth: 1,
    borderColor: '#CBE6E0',
  },
  headerJumpText: { fontSize: rm(11.5), fontWeight: '800', color: C.brand },

  scrollContent: { padding: spacing.md },
  contentInner: { width: '100%' },
  contentInnerTablet: { maxWidth: 740, alignSelf: 'center' },

  /* Success Banner */
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: rs(12),
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#6EE7B7',
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: rv(16),
  },
  successIconWrap: {
    width: rs(36),
    height: rs(36),
    borderRadius: rs(18),
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: { fontSize: rm(14.5), fontWeight: '800', color: '#065F46' },
  successDesc: { fontSize: rm(12), color: '#047857', lineHeight: rm(17), marginTop: 2 },
  refBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(6),
    alignSelf: 'flex-start',
    marginTop: rv(8),
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: rs(10),
    paddingVertical: rv(4),
    borderRadius: radius.md,
  },
  refBadgeLabel: { fontSize: rm(11), fontWeight: '700', color: '#047857' },
  refBadgeCode: { fontSize: rm(12), fontWeight: '800', color: '#065F46' },

  /* Hero */
  heroCard: {
    backgroundColor: C.brandDark,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: rv(18),
    overflow: 'hidden',
    position: 'relative',
    shadowColor: C.brandDark,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 5,
  },
  heroGlowTop: {
    position: 'absolute',
    top: -rs(36),
    right: -rs(28),
    width: rs(130),
    height: rs(130),
    borderRadius: rs(65),
    backgroundColor: 'rgba(20, 184, 166, 0.22)',
  },
  heroGlowBottom: {
    position: 'absolute',
    bottom: -rs(44),
    left: -rs(24),
    width: rs(110),
    height: rs(110),
    borderRadius: rs(55),
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: rv(10) },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(6),
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(204, 251, 241, 0.25)',
    paddingHorizontal: rs(10),
    paddingVertical: rv(4),
    borderRadius: radius.full,
  },
  heroPillText: { fontSize: rm(10), fontWeight: '800', color: '#CCFBF1', letterSpacing: 0.6 },
  heroTitle: {
    fontSize: rm(21),
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: rm(27),
    marginBottom: rv(8),
  },
  heroSub: {
    fontSize: rm(13),
    color: '#D1FAE5',
    lineHeight: rm(19),
    marginBottom: rv(14),
  },
  heroStatsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingVertical: rv(10),
    paddingHorizontal: rs(8),
    marginBottom: rv(14),
  },
  heroStatItem: { flex: 1, alignItems: 'center' },
  heroStatVal: { fontSize: rm(13), fontWeight: '800', color: '#FFFFFF' },
  heroStatLbl: { fontSize: rm(10), fontWeight: '600', color: '#A7F3D0', marginTop: 2 },
  heroStatDivider: { width: 1, height: rv(24), backgroundColor: 'rgba(255,255,255,0.2)' },
  heroCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: rs(8),
    backgroundColor: '#FFFFFF',
    borderRadius: radius.lg,
    paddingVertical: rv(11),
  },
  heroCtaText: { fontSize: rm(13.5), fontWeight: '800', color: C.brandDark },

  /* Section Header */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: rv(10),
    paddingHorizontal: rs(2),
  },
  sectionHeading: { fontSize: rm(15.5), fontWeight: '800', color: C.text },
  sectionTag: {
    fontSize: rm(11),
    fontWeight: '700',
    color: C.brand,
    backgroundColor: '#EAF4F2',
    paddingHorizontal: rs(8),
    paddingVertical: rv(3),
    borderRadius: radius.full,
  },

  /* Benefits Grid */
  benefitsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: rv(10),
    marginBottom: rv(16),
  },
  benefitBox: {
    width: '48.3%',
    backgroundColor: C.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: C.border,
  },
  benefitBoxTablet: {
    width: '23.6%',
  },
  benefitIconBox: {
    width: rs(34),
    height: rs(34),
    borderRadius: rs(10),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: rv(8),
  },
  benefitTitle: { fontSize: rm(13), fontWeight: '800', color: C.text, marginBottom: rv(3) },
  benefitDesc: { fontSize: rm(11.5), color: C.muted, lineHeight: rm(16) },

  /* Onboarding Strip */
  stepsCard: {
    backgroundColor: C.card,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: rv(18),
  },
  stepsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(6),
    marginBottom: rv(12),
  },
  stepsHeaderTitle: { fontSize: rm(13), fontWeight: '800', color: C.text },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  stepItem: { flex: 1, alignItems: 'center' },
  stepNumCircle: {
    width: rs(26),
    height: rs(26),
    borderRadius: rs(13),
    backgroundColor: C.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: rv(6),
  },
  stepNumText: { fontSize: rm(11.5), fontWeight: '800', color: '#FFFFFF' },
  stepTitle: { fontSize: rm(11.5), fontWeight: '700', color: C.text, textAlign: 'center' },
  stepSub: { fontSize: rm(10), fontWeight: '500', color: C.muted, marginTop: 1, textAlign: 'center' },

  /* Form Card */
  formCard: {
    backgroundColor: C.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: C.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  formHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(12),
    paddingBottom: rv(14),
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: rv(14),
  },
  formHeaderBadge: {
    width: rs(38),
    height: rs(38),
    borderRadius: rs(12),
    backgroundColor: C.accentSoft,
    borderWidth: 1,
    borderColor: C.accentBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formTitle: { fontSize: rm(18), fontWeight: '800', color: C.text },
  formSubtitle: { fontSize: rm(12), color: C.muted, marginTop: 2 },

  formGroupHeader: {
    marginBottom: rv(2),
  },
  formGroupTitle: {
    fontSize: rm(10.5),
    fontWeight: '800',
    color: C.accent,
    letterSpacing: 0.8,
  },

  twoColRow: {
    flexDirection: 'row',
    gap: rs(12),
  },
  colHalf: {
    flex: 1,
  },

  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: rv(8),
    marginBottom: rv(6),
  },
  label: {
    fontSize: rm(12.5),
    fontWeight: '700',
    color: '#1E293B',
    marginTop: rv(12),
    marginBottom: rv(6),
  },
  req: { color: C.danger },
  opt: { color: '#94A3B8', fontWeight: '500', fontSize: rm(11.5) },
  charCount: { fontSize: rm(11), fontWeight: '700', color: '#94A3B8' },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(10),
    backgroundColor: C.inputBg,
    borderWidth: 1.2,
    borderColor: C.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: rs(12),
    minHeight: rv(46),
  },
  inputWrapFocused: {
    borderColor: C.accent,
    backgroundColor: '#FFFFFF',
  },
  inputWrapErr: {
    borderColor: C.danger,
    backgroundColor: C.dangerBg,
  },
  inputField: {
    flex: 1,
    paddingVertical: rv(10),
    fontSize: rm(14),
    color: C.text,
  },
  textAreaWrap: {
    backgroundColor: C.inputBg,
    borderWidth: 1.2,
    borderColor: C.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: rs(12),
    paddingVertical: rv(10),
  },
  textAreaField: {
    minHeight: rv(92),
    textAlignVertical: 'top',
    fontSize: rm(14),
    color: C.text,
  },
  errText: {
    fontSize: rm(11.5),
    color: C.danger,
    fontWeight: '600',
    marginTop: rv(4),
  },

  /* Role Select Cards */
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: rs(12),
    padding: rs(12),
    borderRadius: radius.lg,
    borderWidth: 1.2,
    borderColor: C.border,
    backgroundColor: '#FFFFFF',
  },
  roleCardActive: {
    borderColor: C.accent,
    backgroundColor: C.accentSoft,
  },
  roleIconBox: {
    width: rs(36),
    height: rs(36),
    borderRadius: rs(10),
    backgroundColor: '#EAF4F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconBoxActive: {
    backgroundColor: C.accent,
  },
  roleLabel: { fontSize: rm(13.5), fontWeight: '700', color: C.text },
  roleDesc: { fontSize: rm(11.5), color: C.muted, marginTop: 2, lineHeight: rm(15.5) },

  /* Submit CTA */
  submitBtn: {
    marginTop: rv(20),
    backgroundColor: C.brand,
    borderRadius: radius.lg,
    paddingVertical: rv(14),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: rs(8),
    shadowColor: C.brand,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  submitBtnText: { fontSize: rm(15), fontWeight: '800', color: '#FFFFFF' },
  trustFootnote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: rs(5),
    marginTop: rv(12),
  },
  trustFootnoteText: {
    fontSize: rm(11),
    fontWeight: '600',
    color: C.muted,
  },
});
