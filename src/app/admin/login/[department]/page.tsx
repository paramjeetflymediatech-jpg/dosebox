'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import DepartmentLoginView from '@/components/auth/DepartmentLoginView';

export default function DepartmentLoginPage() {
  const params = useParams();
  const department = typeof params?.department === 'string' ? params.department : undefined;
  return <DepartmentLoginView initialDepartment={department} />;
}
