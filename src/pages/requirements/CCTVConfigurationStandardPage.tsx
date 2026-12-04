import { Link } from 'react-router-dom';

const configurationParameters = [
  ['Video Type', 'Video Stream', 'Video Stream'],
  ['Resolution', '1280 × 720 (720P)', '640 × 360 (360P)'],
  ['Bitrate Type', 'Variable', 'Constant'],
  ['Frame Rate', '15 fps', '15 fps'],
  ['Max. Bitrate', '512 Kbps', '256 Kbps'],
  ['Max. Average Bitrate', '256 Kbps', '—'],
  ['Video Encoding', 'H.265', 'H.264'],
  ['H.265+', 'ON', '—'],
  ['Profile', 'Main Profile (default)', '—'],
];

export function CCTVStandardConfirmation({
  checked,
  onChange,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      <input
        id={id}
        type="checkbox"
        aria-label="Confirm camera/NVR/DVR configured as per Standard"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="mt-1"
      />
      <p>
        <label htmlFor={id}>
          I confirm that the camera/NVR/DVR is configured as per the
        </label>
        {' '}
        <Link
          to="/camera-configuration-standard"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-blue-700 underline hover:text-blue-900"
        >
          Standard
        </Link>.
      </p>
    </div>
  );
}

export default function CCTVConfigurationStandardPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-8">
      <section className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">HDD/Pen Drive Requirement</p>
        <h1 className="mb-2 text-2xl font-bold text-slate-900">CCTV Configuration Standard</h1>
        <p className="mb-6 text-sm text-slate-600">Configure the main stream for recording and the sub stream for iCamera live streaming as shown below.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th scope="col" className="border border-slate-200 px-4 py-3 font-semibold">Parameter</th>
                <th scope="col" className="border border-slate-200 px-4 py-3 font-semibold">Main Stream (Recording)</th>
                <th scope="col" className="border border-slate-200 px-4 py-3 font-semibold">Sub Stream (iCamera Live Streaming)</th>
              </tr>
            </thead>
            <tbody>
              {configurationParameters.map(([parameter, mainStream, subStream]) => (
                <tr key={parameter} className="odd:bg-white even:bg-slate-50">
                  <th scope="row" className="border border-slate-200 px-4 py-3 font-medium text-slate-800">{parameter}</th>
                  <td className="border border-slate-200 px-4 py-3 text-slate-700">{mainStream}</td>
                  <td className="border border-slate-200 px-4 py-3 text-slate-700">{subStream}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
