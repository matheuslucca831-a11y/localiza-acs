/** @type {import('next').NextConfig} */
const nextConfig = {
  // Site estático: a segurança fica no Supabase (RLS + verificação em duas etapas)
  output: 'export',
  images: { unoptimized: true },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
