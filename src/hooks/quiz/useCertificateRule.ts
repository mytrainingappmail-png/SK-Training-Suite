import { useCallback, useEffect, useState } from "react";

import { getCertificateChoice, updateQuizMeta } from "../../repositories/quiz/quizRepository";
import type { CertificateChoice } from "../../repositories/quiz/quizRepository";
import { getSettings } from "../../repositories/quiz/quizSettingsRepository";
import type { CertEligibility } from "../../types/quiz";

/**
 * One quiz's / exam's certificate switch, read and changed from the screen where it is running.
 * It is the same pair of columns the builder edits, so the server rules that issue certificates follow it at once.
 */
export function useCertificateRule(quizId: string | undefined, companyId: string | undefined) {
  const [choice, setChoice] = useState<CertificateChoice | null>(null);
  const [companyWho, setCompanyWho] = useState<CertEligibility>("all_pass");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!quizId || !companyId) return;
    let live = true;
    setChoice(null);
    Promise.all([getCertificateChoice(quizId), getSettings(companyId)])
      .then(([row, settings]) => {
        if (!live) return;
        setCompanyWho(settings.cert_eligibility ?? "all_pass");
        setChoice(row);
      })
      .catch(() => { if (live) setError("Could not load the certificate setting."); });
    return () => { live = false; };
  }, [quizId, companyId]);

  const save = useCallback(async (patch: Partial<CertificateChoice>) => {
    if (!quizId || !choice) return;
    const before = choice;
    setChoice({ ...choice, ...patch });
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await updateQuizMeta(quizId, patch);
      setSaved(true);
    } catch {
      setChoice(before);
      setError("Not saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }, [quizId, choice]);

  return {
    loaded: choice !== null,
    on: choice?.issue_certificate ?? false,
    who: choice?.cert_eligibility ?? companyWho,
    saving,
    saved,
    error,
    setOn: (on: boolean) => void save({ issue_certificate: on }),
    setWho: (who: CertEligibility) => void save({ cert_eligibility: who }),
  };
}

export type CertificateRule = ReturnType<typeof useCertificateRule>;
