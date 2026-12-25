import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Input } from '../components/ui/FormFields';
import { Button } from '../components/ui/Button';
import { Alert } from '../components/ui/index';
import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  Cloud,
  CloudOff,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';

export default function LoginPage() {
  const { login, isApiConfigured } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    void login(email, password).then(ok => {
      setLoading(false);
      if (ok) navigate('/dashboard/executive');
      else setError('Invalid email or password.');
    }).catch(error => {
      setLoading(false);
      setError((error as Error).message);
    });
  };

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#f5f8fe] text-slate-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-48 h-[34rem] w-[34rem] rounded-full bg-blue-400/20 blur-3xl" />
        <div className="absolute -bottom-52 right-[-8rem] h-[36rem] w-[36rem] rounded-full bg-cyan-400/15 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(24,86,217,0.07)_1px,transparent_1px),linear-gradient(90deg,rgba(24,86,217,0.07)_1px,transparent_1px)] bg-[size:42px_42px] [mask-image:radial-gradient(ellipse_70%_72%_at_70%_40%,black,transparent)]" />
      </div>

      <div className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-12 px-5 py-8 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:px-12">
        <section className="hidden min-h-[650px] flex-col justify-between py-8 lg:flex">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-600/25">
              <Camera size={24} />
            </span>
            <span>
              <span className="block text-base font-bold tracking-tight">iON CCTV</span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.19em] text-slate-500">Operations workspace</span>
            </span>
          </div>

          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/80 px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-sm">
              <Activity size={14} /> Examination operations workspace
            </span>
            <h1 className="mt-7 text-5xl font-bold leading-[1.08] tracking-[-0.045em] text-slate-950 xl:text-6xl">
              CCTV operations,
              <span className="block bg-gradient-to-r from-blue-700 to-cyan-600 bg-clip-text text-transparent">clearly managed.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-600">
              Coordinate venue requirements, installations, evidence, approvals and operational changes from one secure workspace.
            </p>

            <div className="mt-10 grid max-w-lg grid-cols-3 gap-3">
              {[
                { icon: MapPin, label: 'Venue visibility', detail: 'TC-centred records' },
                { icon: Users, label: 'Team approvals', detail: 'Two-stage review' },
                { icon: CheckCircle2, label: 'Audit trail', detail: 'Tracked changes' },
              ].map(({ icon: Icon, label, detail }) => (
                <div key={label} className="rounded-2xl border border-blue-100 bg-white/75 p-4 shadow-sm shadow-blue-900/[0.04] backdrop-blur">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-50 text-blue-700">
                    <Icon size={18} />
                  </span>
                  <p className="mt-3 text-sm font-bold text-slate-900">{label}</p>
                  <p className="mt-1 text-xs text-slate-500">{detail}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-500">Secure access for authorized examination operations teams.</p>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-600/20">
              <Camera size={21} />
            </span>
            <span>
              <span className="block text-sm font-bold">iON CCTV</span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Operations workspace</span>
            </span>
          </div>

          <div className="rounded-[28px] border border-blue-100 bg-white/95 p-6 shadow-[0_24px_70px_rgba(20,53,110,0.16)] backdrop-blur sm:p-9">
            <div className="mb-7">
              <span className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
                <ShieldCheck size={22} />
              </span>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Authorized access</p>
              <h2 className="mt-2 text-3xl font-bold tracking-[-0.035em] text-slate-950">Sign in to iON CCTV</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">Use your organization email and password to continue.</p>
            </div>

            <div className={`mb-6 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 ${
              isApiConfigured
                ? 'border-emerald-100 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}>
              {isApiConfigured ? <Cloud size={15} className="mt-0.5 shrink-0" /> : <CloudOff size={15} className="mt-0.5 shrink-0" />}
              <span>{isApiConfigured ? 'Cloudflare API configured' : 'Cloudflare API is not configured'}</span>
            </div>

            {error && <div className="mb-5"><Alert type="error" onClose={() => setError('')}>{error}</Alert></div>}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <Input label="Email address" type="email" value={email}
                onChange={e => setEmail(e.target.value)} required autoComplete="username" placeholder="you@company.com" />
              <Input label="Password" type="password" value={password}
                onChange={e => setPassword(e.target.value)} required autoComplete="current-password" placeholder="Enter your password" />
              <Button type="submit" disabled={loading || !isApiConfigured} size="lg"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-blue-600 py-3 font-bold text-white shadow-lg shadow-blue-900/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0">
                {loading ? 'Signing in…' : <>Sign in to workspace <ArrowRight size={16} /></>}
              </Button>
            </form>

            {!isApiConfigured && <p className="mt-4 text-xs leading-5 text-amber-800">
              Ask your administrator to configure the Cloudflare Worker API endpoint before signing in.
            </p>}
            <p className="mt-7 border-t border-slate-100 pt-5 text-center text-[11px] text-slate-400">
              Protected workspace · Authorized users only
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
