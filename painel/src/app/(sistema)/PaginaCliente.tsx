'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function Raiz() {
  const router = useRouter();
  useEffect(() => router.replace('/mapa'), [router]);
  return null;
}
