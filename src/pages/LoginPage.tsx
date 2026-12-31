import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Input } from '../components/ui/FormFields';
import { Button } from '../components/ui/Button';
import { Alert } from '../components/ui/index';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import {
  Activity,
  ArrowRight,
  Camera,
  ClipboardCheck,
  Cloud,
  CloudOff,
  HardDrive,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';

function OperationsIllustration({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`relative overflow-hidden border border-white/15 bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 shadow-2xl shadow-blue-950/20 ${
        compact ? 'aspect-[2.35] rounded-2xl' : 'mt-9 aspect-[1.7] rounded-[26px]'
      }`}
      role="img"
      aria-label="Original illustration of venue locations and CCTV operations"
    >
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_15%,rgba(56,189,248,0.3),transparent_42%)]" />
      <svg
        aria-hidden="true"
        viewBox="0 0 760 440"
        className="absolute inset-0 h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="venue-top" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#dbeafe" />
            <stop offset="1" stopColor="#93c5fd" />
          </linearGradient>
          <linearGradient id="venue-side" x1="0" y1="0" x2="0.9" y2="1">
            <stop stopColor="#3b82f6" />
            <stop offset="1" stopColor="#1e40af" />
          </linearGradient>
          <linearGradient id="venue-shadow" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#0f2a55" />
            <stop offset="1" stopColor="#102044" />
          </linearGradient>
        </defs>
        <path d="M0 330 202 250l115 50 177-101 266 106v135H0V330Z" fill="url(#venue-shadow)" />
        <path d="m-20 305 201-94 178 79 174-98 253 97" stroke="#38bdf8" strokeOpacity=".28" strokeWidth="2" />
        <path d="M73 392 270 293m92 132 190-101m71 108 175-90" stroke="#7dd3fc" strokeOpacity=".28" strokeWidth="2" strokeDasharray="8 10" />
        <path d="m119 274 98-47 117 54-100 49-115-56Z" fill="url(#venue-top)" />
        <path d="m119 274 115 56v58l-115-56v-58Z" fill="#2563eb" />
        <path d="m234 330 100-49v59l-100 48v-58Z" fill="#1e40af" />
        <path d="m153 270 63-30 70 33-64 31-69-34Z" fill="#eff6ff" />
        <path d="m154 270 68 34v27l-68-33v-28Zm81 34 48-23v29l-48 21v-27Z" fill="#60a5fa" />
        <path d="m320 220 124-61 142 68-126 63-140-70Z" fill="url(#venue-top)" />
        <path d="m320 220 140 70v71l-140-72v-69Z" fill="#2563eb" />
        <path d="m460 290 126-63v67l-126 67v-71Z" fill="#1d4ed8" />
        <path d="m365 218 79-39 94 46-80 40-93-47Z" fill="#f8fafc" />
        <path d="m365 218 93 47v35l-93-47v-35Zm93 47 80-40v36l-80 39v-35Z" fill="#60a5fa" />
        <path d="M403 232v20m28-8v21m29-5v21" stroke="#1e3a8a" strokeOpacity=".72" strokeWidth="5" strokeLinecap="round" />
        <path d="m525 331 93-47 112 56-94 48-111-57Z" fill="#bfdbfe" />
        <path d="m525 331 111 57v48l-111-57v-48Z" fill="#2563eb" />
        <path d="m636 388 94-48v48l-94 48v-48Z" fill="#1e40af" />
        <path d="M70 362c30-16 57-16 84 1m-84 16c32-16 60-16 87 1m-87 16c32-16 60-16 87 1" stroke="#67e8f9" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
        <path d="m237 226 70-35 42 21m95-53 50-25 46 22m-44 172 68-34 34 17" stroke="#67e8f9" strokeOpacity=".8" strokeWidth="2" strokeDasharray="5 7" />
        <circle cx="238" cy="226" r="7" fill="#67e8f9" />
        <circle cx="444" cy="159" r="7" fill="#67e8f9" />
        <circle cx="504" cy="327" r="7" fill="#67e8f9" />
        <circle cx="238" cy="226" r="15" stroke="#67e8f9" strokeOpacity=".3" strokeWidth="2" />
        <circle cx="444" cy="159" r="15" stroke="#67e8f9" strokeOpacity=".3" strokeWidth="2" />
        <circle cx="504" cy="327" r="15" stroke="#67e8f9" strokeOpacity=".3" strokeWidth="2" />
      </svg>

      <div className="absolute left-4 top-4 flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/35 px-3 py-2 text-[11px] font-semibold text-white backdrop-blur-md sm:left-6 sm:top-6">
        <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(103,232,249,0.8)]" />
        Venue operations
      </div>
      <div className="absolute bottom-4 left-4 right-4 grid grid-cols-3 gap-2 sm:bottom-6 sm:left-6 sm:right-6 sm:gap-3">
        {[
          { icon: MapPin, label: 'Requirements', compactLabel: 'Plan' },
          { icon: Camera, label: 'CCTV setup', compactLabel: 'CCTV' },
          { icon: ClipboardCheck, label: 'Reviews', compactLabel: 'Review' },
        ].map(({ icon: Icon, label, compactLabel }) => (
          <div key={label} className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/35 px-2.5 py-2.5 text-[10px] font-semibold text-white shadow-lg backdrop-blur-md sm:gap-2.5 sm:px-3.5 sm:py-3 sm:text-xs">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/10 text-cyan-200">
              <Icon size={14} />
            </span>
            <span className="truncate">{compact ? compactLabel : label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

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
      if (ok) navigate('/', { replace: true });
      else setError('Invalid email or password.');
    }).catch(error => {
      setLoading(false);
      setError((error as Error).message);
    });
  };

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[#f4f7fb] text-slate-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-48 -top-56 h-[36rem] w-[36rem] rounded-full bg-blue-400/15 blur-3xl" />
        <div className="absolute -bottom-64 right-[-9rem] h-[38rem] w-[38rem] rounded-full bg-cyan-300/15 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(59,130,246,0.06),transparent_62%)]" />
      </div>

      <div className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-5 py-8 sm:px-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(390px,0.82fr)] lg:gap-16 lg:px-12 lg:py-10">
        <section className="hidden min-h-[760px] flex-col justify-between py-3 lg:flex" aria-labelledby="welcome-title">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-500 text-white shadow-lg shadow-blue-900/20">
              <Camera size={23} />
            </span>
            <span>
              <span className="block text-base font-bold tracking-tight text-slate-950">iON CCTV</span>
              <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Operations workspace</span>
            </span>
          </div>

          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/80 px-3.5 py-2 text-xs font-semibold text-blue-800 shadow-sm backdrop-blur">
              <Activity size={14} /> Built for examination operations
            </span>
            <h1 id="welcome-title" className="mt-6 max-w-xl text-4xl font-bold leading-[1.08] tracking-[-0.045em] text-slate-950 xl:text-5xl">
              One workspace for
              <span className="block bg-gradient-to-r from-blue-700 via-indigo-600 to-cyan-600 bg-clip-text text-transparent">every venue detail.</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
              Plan venue requirements, coordinate temporary CCTV, and manage HDD/Pen Drive records and reviews with the right access for every team.
            </p>

            <OperationsIllustration />

            <div className="mt-6 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { icon: MapPin, label: 'Plan & prepare', detail: 'Venues, exams and schedules' },
                { icon: HardDrive, label: 'Manage coverage', detail: 'CCTV and storage details' },
                { icon: Users, label: 'Review together', detail: 'Permissions and approvals' },
              ].map(({ icon: Icon, label, detail }) => (
                <div key={label} className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 shadow-sm shadow-slate-900/[0.03] backdrop-blur">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100">
                    <Icon size={17} />
                  </span>
                  <span>
                    <span className="block text-xs font-bold text-slate-800">{label}</span>
                    <span className="mt-1 block text-[10px] leading-4 text-slate-500">{detail}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-500">Authorized access for examination operations teams.</p>
        </section>

        <section className="mx-auto w-full max-w-md lg:max-w-[430px]" aria-labelledby="sign-in-title">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-blue-700 to-indigo-500 text-white shadow-md shadow-blue-900/20">
              <Camera size={21} />
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-950">iON CCTV</span>
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Operations workspace</span>
            </span>
          </div>

          <div className="mb-5 lg:hidden">
            <OperationsIllustration compact />
          </div>

          <div className="rounded-[26px] border border-slate-200/80 bg-white/95 p-6 shadow-[0_24px_70px_rgba(15,35,75,0.13)] backdrop-blur sm:p-9">
            <div className="mb-7">
              <div className="mb-5 flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-100">
                  <ShieldCheck size={21} />
                </span>
                <ThemeToggle />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-700">Organization sign-in</p>
              <h2 id="sign-in-title" className="mt-2 text-2xl font-bold tracking-[-0.035em] text-slate-950 sm:text-[28px]">Welcome to iON CCTV</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your organization account to open your assigned workspace.</p>
            </div>

            <div
              role="status"
              className={`mb-6 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 ${
                isApiConfigured
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                  : 'border-amber-200 bg-amber-50/80 text-amber-800'
              }`}
            >
              {isApiConfigured ? <Cloud size={15} className="mt-0.5 shrink-0" /> : <CloudOff size={15} className="mt-0.5 shrink-0" />}
              <span>{isApiConfigured ? 'Sign-in service is ready.' : 'Sign-in is unavailable. Please contact your administrator.'}</span>
            </div>

            {error && <div className="mb-5"><Alert type="error" onClose={() => setError('')}>{error}</Alert></div>}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <Input
                label="Email address"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="username"
                placeholder="you@company.com"
              />
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
              />
              <Button
                type="submit"
                disabled={loading || !isApiConfigured}
                size="lg"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 font-bold shadow-md shadow-blue-900/15"
              >
                {loading ? 'Signing in…' : <>Sign in to workspace <ArrowRight size={16} /></>}
              </Button>
            </form>

            {!isApiConfigured && (
              <p className="mt-4 text-xs leading-5 text-amber-800">
                Ask your administrator to enable the sign-in service for this workspace.
              </p>
            )}

            <div className="mt-7 border-t border-slate-100 pt-5">
              <div className="flex items-start gap-2 text-[11px] leading-5 text-slate-500">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <p>Authorized personnel only. Use this workspace in accordance with your organization’s privacy and data-handling policies.</p>
              </div>
              <p className="mt-4 text-[10px] font-medium text-slate-400">
                © {new Date().getFullYear()} iON CCTV. All rights reserved.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
