export const PARTNERSHIP_INTEREST_OPTIONS = [
  {
    value: 'Retail Pharmacy / Chemist',
    label: 'Retail Pharmacy / Chemist',
    description: 'Standalone medical store or pharmacy chain seeking speciality supply & fulfilment.',
  },
  {
    value: 'Distributor / Wholesaler',
    label: 'Distributor / Wholesaler',
    description: 'Regional stockist, C&F agent, or pharmaceutical distributor.',
  },
  {
    value: 'Hospital / Clinic Supply',
    label: 'Hospital / Clinic Supply',
    description: 'Oncology center, multi-speciality hospital, or doctor clinic procurement.',
  },
  {
    value: 'Individual / Healthcare Associate',
    label: 'Individual / Healthcare Associate',
    description: 'Healthcare entrepreneur, franchise applicant, or patient-care coordinator.',
  },
  {
    value: 'Logistics / Other Business',
    label: 'Logistics / Other Business',
    description: 'Cold-chain delivery partner, diagnostic lab, or corporate healthcare collaborator.',
  },
] as const;

export const PARTNER_APPLICATION_STATUSES = [
  'Pending',
  'Under Review',
  'Approved',
  'Rejected',
] as const;

export type PartnerStatusType = (typeof PARTNER_APPLICATION_STATUSES)[number];

export interface PartnerSubmissionPayload {
  name: string;
  companyName?: string;
  phone: string;
  email: string;
  location: string;
  partnershipInterest: string;
  businessDetails: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePartnerSubmission(raw: Record<string, any>): {
  valid: boolean;
  errors: Record<string, string>;
  sanitized: PartnerSubmissionPayload;
} {
  const name = String(raw?.name ?? '').trim();
  const companyName = String(raw?.companyName ?? '').trim();
  const phone = String(raw?.phone ?? '').trim();
  const email = String(raw?.email ?? '').trim().toLowerCase();
  const location = String(raw?.location ?? '').trim();
  const partnershipInterest = String(raw?.partnershipInterest ?? '').trim();
  const businessDetails = String(raw?.businessDetails ?? '').trim();

  const errors: Record<string, string> = {};

  if (name.length < 2) {
    errors.name = 'Please enter your full name (at least 2 characters).';
  } else if (name.length > 120) {
    errors.name = 'Name must be 120 characters or fewer.';
  }

  if (companyName.length > 160) {
    errors.companyName = 'Company name must be 160 characters or fewer.';
  }

  const digitsOnly = phone.replace(/\D/g, '');
  if (!phone) {
    errors.phone = 'Please enter a contact number.';
  } else if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    errors.phone = 'Please enter a valid 7 to 15 digit contact number.';
  }

  if (!email) {
    errors.email = 'Please enter an email address.';
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address (for example, name@company.com).';
  }

  if (location.length < 2) {
    errors.location = 'Please enter your city, state, or service location.';
  } else if (location.length > 160) {
    errors.location = 'Location must be 160 characters or fewer.';
  }

  if (!partnershipInterest) {
    errors.partnershipInterest = 'Please select your partnership interest.';
  }

  if (businessDetails.length < 10) {
    errors.businessDetails =
      'Please share brief business or partnership details (at least 10 characters).';
  } else if (businessDetails.length > 3000) {
    errors.businessDetails = 'Business details must be 3000 characters or fewer.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      name,
      companyName: companyName || undefined,
      phone,
      email,
      location,
      partnershipInterest,
      businessDetails,
    },
  };
}
