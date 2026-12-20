import { useEffect, useMemo, useState } from 'react';
import { Award, Check, ClipboardCheck, Copy, Plus, UserCheck, UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import {
  useCoachCohortDetail,
  useCoachCohorts,
  useCreateCohort,
  useCreateDrill,
  useGradeDrill,
  useJoinCohort,
  useRemoveCohortMember,
  useSubmitDrill,
} from '@/shared/api/wave3';
import VoiceNoteButton from '@/shared/pwa/VoiceNoteButton';

export default function CoachCohortsPage() {
  usePageHeader({
    title: 'Mentor Coach Cohort Hub',
    subtitle: 'Manage 10–50 trading students per cohort, assign playbook drills & grade execution submissions',
  });

  const cohortsQuery = useCoachCohorts();
  const createCohort = useCreateCohort();
  const joinCohort = useJoinCohort();

  const allCohorts = useMemo(() => {
    const cList = cohortsQuery.data?.coached || [];
    const jList = cohortsQuery.data?.joined || [];
    return [
      ...cList.map((c) => ({ ...c, _role: 'coach' })),
      ...jList.map((c) => ({ ...c, _role: 'student' })),
    ];
  }, [cohortsQuery.data]);

  const [selectedCohortId, setSelectedCohortId] = useState('');
  useEffect(() => {
    if (!selectedCohortId && allCohorts.length > 0) {
      setSelectedCohortId(allCohorts[0].id);
    }
  }, [allCohorts, selectedCohortId]);

  const detailQuery = useCoachCohortDetail(selectedCohortId);
  const createDrill = useCreateDrill(selectedCohortId);
  const submitDrill = useSubmitDrill(selectedCohortId);
  const gradeDrill = useGradeDrill(selectedCohortId);
  const removeMember = useRemoveCohortMember(selectedCohortId);

  // Forms
  const [cohortName, setCohortName] = useState('');
  const [cohortDesc, setCohortDesc] = useState('');
  const [maxMembers, setMaxMembers] = useState('50');
  const [inviteInput, setInviteInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // New drill state
  const [drillTitle, setDrillTitle] = useState('');
  const [drillInstructions, setDrillInstructions] = useState('');
  const [drillSymbol, setDrillSymbol] = useState('');
  const [drillDueDate, setDrillDueDate] = useState('');
  const [drillTargetUser, setDrillTargetUser] = useState('');

  // Per-drill submit / grade drafts
  const [submissionDrafts, setSubmissionDrafts] = useState({});
  const [gradeDrafts, setGradeDrafts] = useState({});

  const detail = detailQuery.data;
  const cohort = detail?.cohort;
  const isCoach = Boolean(detail?.isCoach);
  const members = detail?.members || [];
  const drills = detail?.drills || [];

  const handleCreateCohort = async (e) => {
    e.preventDefault();
    try {
      const res = await createCohort.mutateAsync({
        name: cohortName.trim(),
        description: cohortDesc.trim(),
        maxMembers: Number(maxMembers) || 50,
      });
      toast.success(`Cohort "${res.cohort.name}" created · Code: ${res.cohort.inviteCode}`);
      setCohortName('');
      setCohortDesc('');
      setSelectedCohortId(res.cohort.id);
    } catch (err) {
      toast.error(err?.message || 'Could not create cohort');
    }
  };

  const handleJoinCohort = async (e) => {
    e.preventDefault();
    try {
      const res = await joinCohort.mutateAsync(inviteInput.trim().toUpperCase());
      toast.success(`Joined cohort "${res.cohort.name}"`);
      setInviteInput('');
      setSelectedCohortId(res.cohort.id);
    } catch (err) {
      toast.error(err?.message || 'Invalid invite code');
    }
  };

  const handleAssignDrill = async (e) => {
    e.preventDefault();
    try {
      await createDrill.mutateAsync({
        title: drillTitle.trim(),
        instructions: drillInstructions.trim(),
        symbol: drillSymbol.trim() ? drillSymbol.trim().toUpperCase() : null,
        dueDate: drillDueDate || null,
        targetUserId: drillTargetUser || null,
      });
      toast.success('Drill assigned to cohort');
      setDrillTitle('');
      setDrillInstructions('');
      setDrillSymbol('');
      setDrillDueDate('');
      setDrillTargetUser('');
    } catch (err) {
      toast.error(err?.message || 'Could not assign drill');
    }
  };

  const handleCopyInvite = async () => {
    if (!cohort?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(cohort.inviteCode);
      setCopiedCode(true);
      toast.success('Invite code copied');
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      toast.error('Copy failed');
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Sidebar: Cohorts List + Create/Join */}
      <div className="space-y-4 lg:col-span-4">
        <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
          <h2 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
            <Users size={14} className="text-[#E4B45A]" />
            <span>Your Cohorts ({allCohorts.length})</span>
          </h2>
          {allCohorts.length === 0 ? (
            <p className="text-xs text-[#9098A9]">
              Create a mentor cohort below or enter an invite code from your coach.
            </p>
          ) : (
            <div className="space-y-1.5">
              {allCohorts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCohortId(c.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                    selectedCohortId === c.id
                      ? 'border-[#E4B45A] bg-[#E4B45A]/12 text-white'
                      : 'border-white/10 bg-[#0A0C10] text-[#C7CEDB] hover:border-white/20'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">{c.name}</div>
                    <div className="font-mono text-[10px] text-[#9098A9]">
                      {c._count?.members ?? 0}/{c.maxMembers} seats · {c._count?.drills ?? 0} drills
                    </div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                      c._role === 'coach'
                        ? 'bg-[#E4B45A]/20 text-[#E4B45A]'
                        : 'bg-[#18D49E]/15 text-[#18D49E]'
                    }`}
                  >
                    {c._role}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <form onSubmit={handleCreateCohort} className="space-y-2.5 rounded-2xl border border-white/10 bg-[#101217] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Create Mentor Cohort</h3>
          <input
            value={cohortName}
            onChange={(e) => setCohortName(e.target.value)}
            required
            placeholder="Cohort Name (e.g. Q1 Futures Desk)"
            className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
          />
          <input
            value={cohortDesc}
            onChange={(e) => setCohortDesc(e.target.value)}
            placeholder="Program focus / rules (optional)"
            className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
          />
          <label className="block text-[11px] text-[#9098A9]">
            Max Student Seats (2–50)
            <input
              type="number"
              min="2"
              max="50"
              value={maxMembers}
              onChange={(e) => setMaxMembers(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
            />
          </label>
          <button
            type="submit"
            disabled={createCohort.isPending}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E4B45A] py-2 text-xs font-bold text-[#090B0E]"
          >
            <Plus size={13} /> Create Cohort
          </button>
        </form>

        <form onSubmit={handleJoinCohort} className="space-y-2.5 rounded-2xl border border-white/10 bg-[#101217] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">Join as Student</h3>
          <div className="flex gap-2">
            <input
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
              required
              placeholder="Invite Code (e.g. MVX-A1B2C3)"
              className="flex-1 rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="submit"
              disabled={joinCohort.isPending}
              className="rounded-lg border border-[#18D49E]/40 bg-[#18D49E]/15 px-3 py-2 text-xs font-bold text-[#18D49E]"
            >
              Join
            </button>
          </div>
        </form>
      </div>

      {/* Right Main Area: Cohort Workspace */}
      <div className="space-y-4 lg:col-span-8">
        {!cohort ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#101217] p-12 text-center text-xs text-[#9098A9]">
            Select, create, or join a cohort on the left to manage students and drills.
          </div>
        ) : (
          <>
            {/* Cohort Header */}
            <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-white">{cohort.name}</h2>
                  <p className="text-xs text-[#9098A9]">
                    {cohort.description || 'Structured trading mentorship & execution grading'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-1.5 font-mono text-xs text-[#C7CEDB]">
                    {members.length} / {cohort.maxMembers} seats
                  </span>
                  {isCoach && (
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4B45A]/40 bg-[#E4B45A]/12 px-3 py-1.5 font-mono text-xs font-bold text-[#E4B45A]"
                    >
                      {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                      <span>{cohort.inviteCode}</span>
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Student Roster */}
            <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <UserCheck size={14} className="text-[#18D49E]" />
                <span>Cohort Roster ({members.length})</span>
              </h3>
              {members.length === 0 ? (
                <p className="text-xs text-[#9098A9]">
                  No students enrolled yet. Share invite code <strong className="font-mono text-[#E4B45A]">{cohort.inviteCode}</strong>.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 font-mono text-[10px] uppercase text-[#9098A9]">
                      <tr>
                        <th className="py-2">Trader</th>
                        {isCoach && (
                          <>
                            <th className="py-2">Trades</th>
                            <th className="py-2">Win Rate</th>
                            <th className="py-2">Avg Exec Score</th>
                            <th className="py-2 text-right">Manage</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {members.map((m) => (
                        <tr key={m.memberId}>
                          <td className="py-2 font-semibold text-white">{m.displayName}</td>
                          {isCoach && (
                            <>
                              <td className="py-2 font-mono text-[#C7CEDB]">{m.tradeCount ?? 0}</td>
                              <td className="py-2 font-mono text-[#18D49E]">{m.winRate ?? 0}%</td>
                              <td className="py-2 font-mono text-[#E4B45A]">
                                {m.avgExecutionScore != null ? `${m.avgExecutionScore}/5` : '—'}
                              </td>
                              <td className="py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => removeMember.mutate(m.userId)}
                                  className="inline-flex items-center gap-1 rounded border border-[#F45866]/35 px-2 py-0.5 text-[10px] text-[#FB7185] hover:bg-[#F45866]/15"
                                >
                                  <UserMinus size={11} /> Remove
                                </button>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Assign Drill (Coach Only) */}
            {isCoach && (
              <form onSubmit={handleAssignDrill} className="space-y-3 rounded-2xl border border-white/10 bg-[#101217] p-4">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                  <ClipboardCheck size={14} className="text-[#E4B45A]" />
                  <span>Assign Execution Drill</span>
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <input
                    value={drillTitle}
                    onChange={(e) => setDrillTitle(e.target.value)}
                    required
                    placeholder="Drill title (e.g. NQ Opening Drive Discipline)"
                    className="rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white sm:col-span-2"
                  />
                  <input
                    value={drillSymbol}
                    onChange={(e) => setDrillSymbol(e.target.value.toUpperCase())}
                    placeholder="Symbol (opt)"
                    className="rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    type="date"
                    value={drillDueDate}
                    onChange={(e) => setDrillDueDate(e.target.value)}
                    className="rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <textarea
                    rows={2}
                    value={drillInstructions}
                    onChange={(e) => setDrillInstructions(e.target.value)}
                    placeholder="Criteria, risk caps, and replay/chart review instructions..."
                    className="rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white sm:col-span-2"
                  />
                  <div className="space-y-2">
                    <select
                      value={drillTargetUser}
                      onChange={(e) => setDrillTargetUser(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
                    >
                      <option value="">All Cohort Students</option>
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={createDrill.isPending}
                      className="w-full rounded-lg bg-[#E4B45A] py-2 text-xs font-bold text-[#090B0E]"
                    >
                      Assign Drill
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Drills List */}
            <section className="space-y-3 rounded-2xl border border-white/10 bg-[#101217] p-4">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <Award size={14} className="text-[#E4B45A]" />
                <span>Assigned Drills ({drills.length})</span>
              </h3>
              {drills.length === 0 ? (
                <p className="text-xs text-[#9098A9]">No drills assigned in this cohort yet.</p>
              ) : (
                drills.map((d) => {
                  const gDraft = gradeDrafts[d.id] || { grade: d.grade || 'A', feedback: d.coachFeedback || '' };
                  const subDraft = submissionDrafts[d.id] ?? d.studentNotes ?? '';
                  return (
                    <div key={d.id} className="space-y-2.5 rounded-xl border border-white/10 bg-[#0A0C10] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{d.title}</span>
                          {d.symbol && (
                            <span className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#E4B45A]">
                              {d.symbol}
                            </span>
                          )}
                          {d.dueDate && (
                            <span className="font-mono text-[10px] text-[#9098A9]">Due {d.dueDate}</span>
                          )}
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            d.status === 'graded'
                              ? 'bg-[#18D49E]/15 text-[#18D49E]'
                              : d.status === 'submitted'
                                ? 'bg-[#E4B45A]/15 text-[#E4B45A]'
                                : 'bg-white/10 text-[#C7CEDB]'
                          }`}
                        >
                          {d.status}
                          {d.grade ? ` · Grade ${d.grade}` : ''}
                        </span>
                      </div>

                      {d.instructions && <p className="text-xs text-[#C7CEDB]">{d.instructions}</p>}

                      {d.studentNotes && (
                        <div className="rounded-lg border border-white/[0.06] bg-[#101217] p-2.5 text-xs text-[#C7CEDB]">
                          <strong className="text-[#E4B45A]">Student Submission: </strong>
                          {d.studentNotes}
                        </div>
                      )}

                      {d.coachFeedback && (
                        <div className="rounded-lg border border-[#18D49E]/25 bg-[#18D49E]/10 p-2.5 text-xs text-[#D5F5EA]">
                          <strong className="text-[#18D49E]">Coach Feedback ({d.grade}): </strong>
                          {d.coachFeedback}
                        </div>
                      )}

                      {!isCoach && d.status !== 'graded' && (
                        <div className="space-y-2 border-t border-white/10 pt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-[#9098A9]">Submit Drill Reflection</span>
                            <VoiceNoteButton
                              onTranscript={(txt) =>
                                setSubmissionDrafts((p) => ({
                                  ...p,
                                  [d.id]: `${p[d.id] || ''} ${txt}`.trim(),
                                }))
                              }
                            />
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={subDraft}
                              onChange={(e) => setSubmissionDrafts((p) => ({ ...p, [d.id]: e.target.value }))}
                              placeholder="Write or dictate execution summary & chart observations..."
                              className="flex-1 rounded-lg border border-white/10 bg-[#101217] px-3 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await submitDrill.mutateAsync({ drillId: d.id, studentNotes: subDraft });
                                  toast.success('Drill submitted for coach review');
                                } catch (err) {
                                  toast.error(err?.message || 'Submission failed');
                                }
                              }}
                              className="rounded-lg bg-[#18D49E] px-3 py-1.5 text-xs font-bold text-[#090B0E]"
                            >
                              Submit
                            </button>
                          </div>
                        </div>
                      )}

                      {isCoach && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                          <select
                            value={gDraft.grade}
                            onChange={(e) =>
                              setGradeDrafts((p) => ({ ...p, [d.id]: { ...gDraft, grade: e.target.value } }))
                            }
                            className="rounded-lg border border-white/10 bg-[#101217] px-2.5 py-1.5 font-mono text-xs text-white"
                          >
                            {['A+', 'A', 'B+', 'B', 'C', 'D', 'Retry'].map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                          <input
                            value={gDraft.feedback}
                            onChange={(e) =>
                              setGradeDrafts((p) => ({ ...p, [d.id]: { ...gDraft, feedback: e.target.value } }))
                            }
                            placeholder="Coach grading notes..."
                            className="flex-1 rounded-lg border border-white/10 bg-[#101217] px-3 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await gradeDrill.mutateAsync({
                                  drillId: d.id,
                                  grade: gDraft.grade,
                                  coachFeedback: gDraft.feedback,
                                });
                                toast.success('Drill graded');
                              } catch (err) {
                                toast.error(err?.message || 'Grading failed');
                              }
                            }}
                            className="rounded-lg bg-[#E4B45A] px-3 py-1.5 text-xs font-bold text-[#090B0E]"
                          >
                            Save Grade
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
