'use client';

import React, { useState, useRef, useId } from 'react';
import {
  Handshake,
  Building2,
  Truck,
  ShieldCheck,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Clock,
  FileCheck2,
  Sparkles,
} from 'lucide-react';
import {
  PARTNERSHIP_INTEREST_OPTIONS,
  validatePartnerSubmission,
} from '@/lib/partnerConstants';

type FormValues = {
  name: string;
  companyName: string;
  phone: string;
  email: string;
  location: string;
  partnershipInterest: string;
  businessDetails: string;
  website_hp: string;
};

const INITIAL_VALUES: FormValues = {
  name: '',
  companyName: '',
  phone: '',
  email: '',
  location: '',
  partnershipInterest: PARTNERSHIP_INTEREST_OPTIONS[0].value,
  businessDetails: '',
  website_hp: '',
};

export default function PartnerPage() {
  const formHeadingId = useId();
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'success' | 'error'>('idle');
  const [serverMessage, setServerMessage] = useState('');
  const [submittedRef, setSubmittedRef] = useState('');

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLTextAreaElement>(null);

  const handleFieldChange = (field: keyof FormValues, nextValue: string) => {
    const nextValues = { ...values, [field]: nextValue };
    setValues(nextValues);

    // Clear existing field error immediately once user edits and resolves it
    if (fieldErrors[field]) {
      const check = validatePartnerSubmission(nextValues);
      if (!check.errors[field]) {
        setFieldErrors((prev) => {
          const updated = { ...prev };
          delete updated[field];
          return updated;
        });
      }
    }
  };

  const handleFieldBlur = (field: keyof FormValues) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const check = validatePartnerSubmission(values);
    setFieldErrors((prev) => {
      const updated = { ...prev };
      if (check.errors[field]) {
        updated[field] = check.errors[field];
      } else {
        delete updated[field];
      }
      return updated;
    });
  };

  const focusFirstInvalid = (errors: Record<string, string>) => {
    const orderedRefs: Array<[string, React.RefObject<any>]> = [
      ['name', nameRef],
      ['phone', phoneRef],
      ['email', emailRef],
      ['location', locationRef],
      ['businessDetails', detailsRef],
    ];
    for (const [key, ref] of orderedRefs) {
      if (errors[key] && ref.current) {
        ref.current.focus();
        return;
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitState('idle');
    setServerMessage('');

    const validation = validatePartnerSubmission(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setTouched({
        name: true,
        phone: true,
        email: true,
        location: true,
        partnershipInterest: true,
        businessDetails: true,
      });
      setSubmitState('error');
      setServerMessage('Please correct the highlighted fields below before submitting.');
      focusFirstInvalid(validation.errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const json = await res.json();

      if (res.ok && json.success) {
        setSubmitState('success');
        setSubmittedRef(json.data?.applicationCode || '');
        setServerMessage(
          json.message || 'Partner application submitted successfully. Our team will reach out shortly.'
        );
        setValues(INITIAL_VALUES);
        setTouched({});
        setFieldErrors({});
      } else {
        setSubmitState('error');
        if (json.errors && typeof json.errors === 'object') {
          setFieldErrors(json.errors);
          focusFirstInvalid(json.errors);
        }
        setServerMessage(json.message || 'Unable to submit your partner application.');
      }
    } catch {
      setSubmitState('error');
      setServerMessage('A network error occurred. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen">
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200 pt-16 pb-20 sm:pt-20 sm:pb-24">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808010_1px,transparent_1px),linear-gradient(to_bottom,#80808010_1px,transparent_1px)] bg-[size:28px_28px]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-brand-50 text-brand-700 text-xs sm:text-sm font-bold mb-6 border border-brand-200">
            <Handshake className="w-4 h-4 text-brand-600" />
            DoseBox Partner Network
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight max-w-4xl mx-auto leading-tight mb-5">
            Grow Together With <span className="text-brand-600">India&apos;s Speciality Pharmacy Network</span>
          </h1>
          <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto mb-8 leading-relaxed">
            Whether you operate a retail pharmacy, regional distributorship, hospital clinic, or are an individual
            healthcare collaborator, partner with DoseBox to deliver genuine life-saving and chronic care medicines.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href="#partner-registration"
              className="inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-bold px-8 py-3.5 rounded-full shadow-lg shadow-brand-200 transition-all text-base w-full sm:w-auto"
            >
              <span>Apply to Become a Partner</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <a
              href="#partnership-models"
              className="inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 font-semibold px-7 py-3.5 rounded-full border border-slate-200 shadow-xs transition-all text-base w-full sm:w-auto"
            >
              <span>Explore Partner Programs</span>
            </a>
          </div>
        </div>
      </section>

      {/* Partnership Benefits */}
      <section id="partnership-models" className="py-16 bg-slate-50 border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-3">
              Built for Healthcare Businesses &amp; Individuals
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              Join an accredited supply chain with transparent margins, regulatory documentation, and pan-India cold-chain fulfillment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center mb-4">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Authentic WHO-GMP Supply</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Direct manufacturer sourcing with batch traceability, Drug License compliance, and GST-ready invoices.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                <Truck className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">2–8°C Cold-Chain Logistics</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Validated thermal packaging and priority dispatch for oncology, biologics, transplant, and chronic formulations.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
                <TrendingUp className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Attractive Partner Margins</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Competitive institutional pricing, priority stock allocation, and dedicated business account coordination.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4">
                <Building2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-2">Open to Multiple Roles</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Pharmacies, distributors, hospitals, doctors, and individual healthcare associates can all register in minutes.
              </p>
            </div>
          </div>

          {/* 3-Step Onboarding Strip */}
          <div className="mt-10 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs">
            <h3 className="text-base font-bold text-slate-900 mb-5 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-600" />
              How Partner Onboarding Works
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  1
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Submit Registration Form</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Share your contact details, location, and partnership interest below in under two minutes.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  2
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Team &amp; Compliance Review</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Our partnerships team reviews your application directly inside our admin portal and contacts you.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  3
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Approval &amp; Activation</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Complete commercial terms and begin sourcing or collaborating seamlessly with DoseBox.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Registration Form Section */}
      <section id="partner-registration" className="py-16 sm:py-20 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-slate-50/70 rounded-3xl border border-slate-200 p-6 sm:p-10 shadow-sm">
            <div className="mb-8">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-xs font-bold mb-3 border border-brand-200">
                <FileCheck2 className="w-3.5 h-3.5" />
                Partner Registration Form
              </div>
              <h2 id={formHeadingId} className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Register Your Partnership Interest
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-2">
                Fields marked with <span className="text-rose-600 font-bold" aria-hidden="true">*</span> are required. Our partnerships team reviews every submission.
              </p>
            </div>

            {submitState === 'success' && (
              <div
                role="status"
                aria-live="polite"
                className="mb-8 rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex items-start gap-3.5 text-emerald-900"
              >
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-base">Application Received!</h3>
                  <p className="text-sm text-emerald-800 mt-1">{serverMessage}</p>
                  {submittedRef && (
                    <p className="text-xs font-bold text-emerald-700 mt-2">
                      Reference ID: <span className="font-mono bg-white px-2 py-0.5 rounded border border-emerald-200">{submittedRef}</span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {submitState === 'error' && serverMessage && (
              <div
                role="alert"
                aria-live="assertive"
                className="mb-6 rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-rose-800"
              >
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <p className="text-sm font-medium">{serverMessage}</p>
              </div>
            )}

            <form
              method="POST"
              action="/api/partners"
              noValidate
              aria-labelledby={formHeadingId}
              onSubmit={handleSubmit}
              className="space-y-6"
            >
              {/* Accessible Honeypot Field */}
              <div
                style={{
                  position: 'absolute',
                  left: '-9999px',
                  width: '1px',
                  height: '1px',
                  overflow: 'hidden',
                }}
                aria-hidden="true"
              >
                <label htmlFor="partner-website-hp">Leave this field blank</label>
                <input
                  id="partner-website-hp"
                  name="website_hp"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={values.website_hp}
                  onChange={(e) => handleFieldChange('website_hp', e.target.value)}
                />
              </div>

              {/* Full Name */}
              <div>
                <label htmlFor="partner-name" className="block text-sm font-bold text-slate-800 mb-1.5">
                  Full Name <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <input
                  ref={nameRef}
                  id="partner-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={values.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  onBlur={() => handleFieldBlur('name')}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'partner-name-error' : undefined}
                  placeholder="Enter your full name"
                  className={`w-full min-h-[48px] px-4 py-3 text-base rounded-xl bg-white border transition-colors text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    fieldErrors.name
                      ? 'border-rose-500 ring-1 ring-rose-500'
                      : 'border-slate-300 hover:border-slate-400'
                  }`}
                />
                {fieldErrors.name && (
                  <p id="partner-name-error" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.name}</span>
                  </p>
                )}
              </div>

              {/* Company Name (Optional) */}
              <div>
                <label htmlFor="partner-company" className="block text-sm font-bold text-slate-800 mb-1.5">
                  Company / Organization Name <span className="text-slate-400 font-normal">(If applicable)</span>
                </label>
                <input
                  id="partner-company"
                  name="companyName"
                  type="text"
                  autoComplete="organization"
                  enterKeyHint="next"
                  value={values.companyName}
                  onChange={(e) => handleFieldChange('companyName', e.target.value)}
                  onBlur={() => handleFieldBlur('companyName')}
                  aria-invalid={Boolean(fieldErrors.companyName)}
                  aria-describedby="partner-company-help"
                  placeholder="e.g., MedCare Pharma Distributors Pvt. Ltd."
                  className="w-full min-h-[48px] px-4 py-3 text-base rounded-xl bg-white border border-slate-300 hover:border-slate-400 text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                />
                <p id="partner-company-help" className="mt-1 text-xs text-slate-500">
                  Leave blank if you are registering as an individual associate.
                </p>
              </div>

              {/* Contact Number & Email Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="partner-phone" className="block text-sm font-bold text-slate-800 mb-1.5">
                    Contact Number <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={phoneRef}
                    id="partner-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    required
                    autoComplete="tel"
                    enterKeyHint="next"
                    value={values.phone}
                    onChange={(e) => handleFieldChange('phone', e.target.value)}
                    onBlur={() => handleFieldBlur('phone')}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    aria-describedby={fieldErrors.phone ? 'partner-phone-error' : 'partner-phone-help'}
                    placeholder="+91 98XXXXXXXX"
                    className={`w-full min-h-[48px] px-4 py-3 text-base rounded-xl bg-white border transition-colors text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                      fieldErrors.phone
                        ? 'border-rose-500 ring-1 ring-rose-500'
                        : 'border-slate-300 hover:border-slate-400'
                    }`}
                  />
                  {fieldErrors.phone ? (
                    <p id="partner-phone-error" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.phone}</span>
                    </p>
                  ) : (
                    <p id="partner-phone-help" className="mt-1 text-xs text-slate-500">
                      Include country code or 10-digit mobile number.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="partner-email" className="block text-sm font-bold text-slate-800 mb-1.5">
                    Email Address <span className="text-rose-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={emailRef}
                    id="partner-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={values.email}
                    onChange={(e) => handleFieldChange('email', e.target.value)}
                    onBlur={() => handleFieldBlur('email')}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'partner-email-error' : undefined}
                    placeholder="name@company.com"
                    className={`w-full min-h-[48px] px-4 py-3 text-base rounded-xl bg-white border transition-colors text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                      fieldErrors.email
                        ? 'border-rose-500 ring-1 ring-rose-500'
                        : 'border-slate-300 hover:border-slate-400'
                    }`}
                  />
                  {fieldErrors.email && (
                    <p id="partner-email-error" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.email}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Location */}
              <div>
                <label htmlFor="partner-location" className="block text-sm font-bold text-slate-800 mb-1.5">
                  Location <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <input
                  ref={locationRef}
                  id="partner-location"
                  name="location"
                  type="text"
                  required
                  autoComplete="address-level2"
                  enterKeyHint="next"
                  value={values.location}
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  onBlur={() => handleFieldBlur('location')}
                  aria-invalid={Boolean(fieldErrors.location)}
                  aria-describedby={fieldErrors.location ? 'partner-location-error' : 'partner-location-help'}
                  placeholder="City & State (e.g., New Delhi, Delhi or Mumbai, Maharashtra)"
                  className={`w-full min-h-[48px] px-4 py-3 text-base rounded-xl bg-white border transition-colors text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    fieldErrors.location
                      ? 'border-rose-500 ring-1 ring-rose-500'
                      : 'border-slate-300 hover:border-slate-400'
                  }`}
                />
                {fieldErrors.location ? (
                  <p id="partner-location-error" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.location}</span>
                  </p>
                ) : (
                  <p id="partner-location-help" className="mt-1 text-xs text-slate-500">
                    Specify the city, state, or service region where you operate.
                  </p>
                )}
              </div>

              {/* Partnership Interest (Radio Fieldset - 5 options) */}
              <fieldset className="space-y-3">
                <legend className="text-sm font-bold text-slate-800 mb-2">
                  Partnership Interest <span className="text-rose-600" aria-hidden="true">*</span>
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PARTNERSHIP_INTEREST_OPTIONS.map((option) => {
                    const isChecked = values.partnershipInterest === option.value;
                    const radioId = `interest-${option.value.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                    return (
                      <label
                        key={option.value}
                        htmlFor={radioId}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all min-h-[56px] ${
                          isChecked
                            ? 'bg-brand-50/70 border-brand-500 ring-1 ring-brand-500'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <input
                          id={radioId}
                          type="radio"
                          name="partnershipInterest"
                          value={option.value}
                          checked={isChecked}
                          onChange={(e) => handleFieldChange('partnershipInterest', e.target.value)}
                          className="mt-1 h-4 w-4 accent-brand-600 shrink-0"
                        />
                        <span>
                          <span className="block text-sm font-bold text-slate-900">{option.label}</span>
                          <span className="block text-xs text-slate-500 mt-0.5 leading-snug">
                            {option.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Business / Partnership Details */}
              <div>
                <label htmlFor="partner-details" className="block text-sm font-bold text-slate-800 mb-1.5">
                  Business &amp; Partnership Details <span className="text-rose-600" aria-hidden="true">*</span>
                </label>
                <textarea
                  ref={detailsRef}
                  id="partner-details"
                  name="businessDetails"
                  rows={4}
                  required
                  value={values.businessDetails}
                  onChange={(e) => handleFieldChange('businessDetails', e.target.value)}
                  onBlur={() => handleFieldBlur('businessDetails')}
                  aria-invalid={Boolean(fieldErrors.businessDetails)}
                  aria-describedby={fieldErrors.businessDetails ? 'partner-details-error' : 'partner-details-help'}
                  placeholder="Tell us about your pharmacy, distribution setup, hospital requirements, Drug License / GST status, or how you would like to partner with DoseBox..."
                  className={`w-full px-4 py-3 text-base rounded-xl bg-white border transition-colors text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    fieldErrors.businessDetails
                      ? 'border-rose-500 ring-1 ring-rose-500'
                      : 'border-slate-300 hover:border-slate-400'
                  }`}
                />
                {fieldErrors.businessDetails ? (
                  <p id="partner-details-error" className="mt-1.5 text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.businessDetails}</span>
                  </p>
                ) : (
                  <p id="partner-details-help" className="mt-1 text-xs text-slate-500">
                    Share at least 10 characters covering your business profile or partnership goals.
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white font-bold px-8 py-3.5 min-h-[48px] rounded-xl shadow-md shadow-brand-200 transition-all text-base cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Submitting Application...</span>
                    </>
                  ) : (
                    <>
                      <Handshake className="w-5 h-5" />
                      <span>Submit Partner Application</span>
                    </>
                  )}
                </button>
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  Typical team review within 1–2 business days
                </p>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
