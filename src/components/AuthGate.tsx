import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ShieldCheck, ArrowRight, Layers, FileCheck2, BarChart3, Building2 } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { RadicalTgLogo } from './RadicalTgLogo';
import { CircularTeamArtwork } from './RadicalTgArtwork';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sign-in.';
      setError(msg.replace('Firebase: ', ''));
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6FF] flex flex-col lg:flex-row">
      {/* Left Structural Brand Panel — Radical TG Plum */}
      <div className="lg:w-[56%] bg-[#2A1F38] text-white px-8 py-10 lg:px-14 lg:py-12 flex flex-col justify-between">
        <div>
          <div className="mb-10">
            <RadicalTgLogo variant="dark" size="lg" subtitle="Building What’s Next" />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-center">
            <div className="xl:col-span-7">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-[#E7DDF0] mb-3">
                <span className="w-2 h-2 bg-[#F2994A] inline-block shrink-0" />
                <span>IT &amp; Consulting for a Circular Economy</span>
              </div>
              <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance] mb-4">
                One connected system, from the bin to the balance sheet.
              </h1>
              <p className="text-sm text-[#E2D9EC] leading-relaxed mb-6">
                Multi-warehouse recycling &amp; ITAD ERP with locked Master Item Catalogs, Oracle 6-segment COA governance, AS/NZS 5377 compliance certificates, and seamless handoff to Oracle Fusion, NetSuite, Xero, and MYOB.
              </p>
            </div>
            <div className="xl:col-span-5 max-w-[260px] xl:max-w-none">
              <CircularTeamArtwork />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 border-t border-[#4B3862] pt-7 mt-8">
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1">
                <Building2 className="w-4 h-4 text-[#F2994A] shrink-0" />
                Instant Tenant Provisioning
              </div>
              <p className="text-xs text-[#E2D9EC]/85 leading-relaxed">
                Initialize legal entities, Australian warehouses, controlled item SKUs, and AS/NZS 5377 / R2v3 / NTCRS profiles in minutes.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1">
                <Layers className="w-4 h-4 text-[#5AAEE6] shrink-0" />
                Controlled Material &amp; Bin Intake
              </div>
              <p className="text-xs text-[#E2D9EC]/85 leading-relaxed">
                Pre-configured material groups lock warehouse receiving directly to Oracle Natural Accounts and Revenue Streams.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1">
                <FileCheck2 className="w-4 h-4 text-[#EE7DB3] shrink-0" />
                Certificates &amp; Client Portal
              </div>
              <p className="text-xs text-[#E2D9EC]/85 leading-relaxed">
                Generate AS/NZS 5377:2013 Certificates of Destruction &amp; Recycling and Processed Audit Settlement Reports.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-white font-semibold text-sm mb-1">
                <BarChart3 className="w-4 h-4 text-[#8DC63F] shrink-0" />
                External ERP Finance Handoff
              </div>
              <p className="text-xs text-[#E2D9EC]/85 leading-relaxed">
                Originate AR billing &amp; AP accruals with 6-segment COA strings and export ready-to-post batches for Oracle, NetSuite, Xero, or MYOB.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-8 mt-8 border-t border-[#4B3862] flex flex-wrap items-center justify-between gap-2 text-xs text-[#B7A3DA]">
          <span>© 2026 Radical TG · Building What’s Next</span>
          <span>AS/NZS 5377 · R2v3 · NTCRS · ISO 27001 Aligned</span>
        </div>
      </div>

      {/* Right Sign-In Panel — Radical TG Lavender Canvas */}
      <div className="lg:w-[44%] flex items-center justify-center px-6 py-12 lg:px-14 bg-[#FAF6FF]">
        <div className="w-full max-w-md bg-white border border-[#E4DEE8] rounded-lg p-8">
          <div className="h-1.5 w-full flex rounded-sm overflow-hidden mb-6">
            <span className="flex-1 bg-[#F2994A]" />
            <span className="flex-1 bg-[#5AAEE6]" />
            <span className="flex-1 bg-[#8DC63F]" />
            <span className="flex-1 bg-[#36B9AC]" />
            <span className="flex-1 bg-[#EE7DB3]" />
          </div>

          <div className="mb-6">
            <h2 className="font-display text-xl font-bold text-[#2A1F38] tracking-tight mb-2">
              Sign in or initialize a workspace
            </h2>
            <p className="text-sm text-[#5B5367] leading-relaxed">
              Authenticate with Google to access your existing business workspace or run the guided setup for a new waste &amp; recycling operator.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#4B3862] rounded-md hover:bg-[#3A2A4F] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{signingIn ? 'Authenticating...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          <div className="mt-6 pt-6 border-t border-[#E4DEE8] space-y-2.5 text-xs text-[#5B5367]">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#36B9AC] shrink-0 mt-0.5" />
              <span>
                Each workspace is isolated per tenant in Cloud Firestore with verified-user security rules and role-based access control.
              </span>
            </div>
            <p className="pl-6 text-[#5B5367]">
              New accounts start with a 3-step onboarding flow—choose a clean production tenant or launch the Australian multi-warehouse demo.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
