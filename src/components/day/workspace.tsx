import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Sun,
  BookOpen,
  Leaf,
  Target,
  Heart,
  Users,
  ChartNoAxesCombined,
  LogOut,
  Plus,
  ArrowRight,
  Check,
  Trash2,
  Shield,
  Menu,
  X,
  Copy,
  Flower2,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { dayQuery, overviewQuery } from "@/lib/day.queries";
import { sections, localDate, kazakhDate, completionRate, type Section } from "@/lib/day";
import botanical from "@/assets/botanicals.asset.json";
const icons = {
  sun: Sun,
  book: BookOpen,
  leaf: Leaf,
  target: Target,
  heart: Heart,
  users: Users,
  chart: ChartNoAxesCombined,
};
const moods = ["😔", "😕", "😐", "🙂", "😊"];
const moodLabels = ["Қиын күн", "Көңілсіз", "Бірқалыпты", "Жақсы", "Керемет"];
export function Workspace({
  section,
  initialMetric,
}: {
  section: Section;
  initialMetric?: "habits" | "goals" | "diary" | "mood";
}) {
  const { data } = useSuspenseQuery(dayQuery);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [mobile, setMobile] = useState(false);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mood, setMood] = useState(4);
  const [note, setNote] = useState("");
  const [adminTab, setAdminTab] = useState("profiles");
  const [friendQuery, setFriendQuery] = useState("");
  const [friendResults, setFriendResults] = useState<{id:string;display_name:string}[]>([]);
  const [friendships, setFriendships] = useState<any[]>([]);
  const [taskInvites, setTaskInvites] = useState<any[]>([]);
  const [friendNames, setFriendNames] = useState<Record<string,string>>({});
  const [selectedFriendStats, setSelectedFriendStats] = useState<string | null>(null);
  const [socialTab, setSocialTab] = useState<"friends" | "requests" | "invites">("friends");
  const db = supabase as any;
  const today = localDate();
  const loadSocialData = async () => {
    const [f, i] = await Promise.all([
      db.from("friendships").select("*").or(`requester_id.eq.${data.uid},addressee_id.eq.${data.uid}`),
      db.from("task_invites").select("*").or(`recipient_id.eq.${data.uid},sender_id.eq.${data.uid}`),
    ]);
    if (!f.error) setFriendships(f.data ?? []);
    if (!i.error) setTaskInvites(i.data ?? []);
    const ids = new Set<string>();
    for (const row of [...(f.data ?? []), ...(i.data ?? [])]) { ids.add(row.requester_id); ids.add(row.addressee_id); ids.add(row.sender_id); ids.add(row.recipient_id); }
    for (const task of data.tasks) ids.add(task.user_id);
    ids.delete(data.uid);
    if (ids.size) {
      const names = await db.from("profiles").select("id,display_name").in("id", [...ids]);
      if (!names.error) setFriendNames(Object.fromEntries((names.data ?? []).map((p:any) => [p.id,p.display_name || "Қолданушы"])));
    }
  };
  useEffect(() => { if (section === "/shared") void loadSocialData(); }, [section, data.uid, data.tasks.length]);
  const now = new Date();
  const formatCalendarDate = (date: Date) =>
    `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;
  const [calendarMode, setCalendarMode] = useState<"week" | "month" | "year">("month");
  const [calendarYear, setCalendarYear] = useState(now.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(now.getMonth());
  const [calendarMetric, setCalendarMetric] = useState<"habits" | "goals" | "diary" | "mood">(
    initialMetric ?? "habits",
  );
  const [selectedDay, setSelectedDay] = useState(today);
  const changeCalendarYear = (delta: number) => {
    const next = calendarYear + delta;
    setCalendarYear(next);
    setSelectedDay(
      `${next}-${String(calendarMonth + 1).padStart(2, "0")}-${String(Math.min(Number(selectedDay.slice(8, 10)), new Date(next, calendarMonth + 1, 0).getDate())).padStart(2, "0")}`,
    );
  };
  const changeCalendarMonth = (month: number) => {
    setCalendarMonth(month);
    setSelectedDay(
      `${calendarYear}-${String(month + 1).padStart(2, "0")}-${String(Math.min(Number(selectedDay.slice(8, 10)), new Date(calendarYear, month + 1, 0).getDate())).padStart(2, "0")}`,
    );
  };
  const selectedDate = new Date(`${selectedDay}T12:00:00`);
  const dateString = (date: Date) => localDate(date);
  const monthCellsFor = (year: number, month: number) => {
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  };
  const selectedLogs = data.logs.filter((x) => x.log_date === selectedDay);
  const selectedHabits = data.habits.filter((h) => h.created_at.slice(0, 10) <= selectedDay);
  const dayGoals = data.goals.filter((g) => g.goal_date === selectedDay);
  const goalProgressAt = (goalId: string, date: string) =>
    data.goalProgress.find((x) => x.goal_id === goalId && x.log_date === date);
  const selectedGoalsDone = dayGoals.filter(
    (g) => goalProgressAt(g.id, selectedDay)?.progress === 100,
  ).length;
  const selectedDiary = data.diary.filter((x) => x.entry_date === selectedDay);
  const selectedMood = data.moods.find((x) => x.log_date === selectedDay);
  const periodStart = new Date(selectedDate);
  const periodEnd = new Date(selectedDate);
  if (calendarMode === "week") {
    const weekday = (periodStart.getDay() + 6) % 7;
    periodStart.setDate(periodStart.getDate() - weekday);
    periodEnd.setDate(periodStart.getDate() + 6);
  }
  if (calendarMode === "month") {
    periodStart.setFullYear(calendarYear, calendarMonth, 1);
    periodEnd.setFullYear(calendarYear, calendarMonth + 1, 0);
  }
  if (calendarMode === "year") {
    periodStart.setFullYear(calendarYear, 0, 1);
    periodEnd.setFullYear(calendarYear, 11, 31);
  }
  const rangeStart = dateString(periodStart);
  const rangeEnd = dateString(periodEnd);
  const inPeriod = (date: string) => date >= rangeStart && date <= rangeEnd;
  const periodMoods = data.moods.filter((x) => inPeriod(x.log_date));
  const periodMoodAverage = periodMoods.length
    ? (periodMoods.reduce((sum, m) => sum + m.mood, 0) / periodMoods.length).toFixed(1)
    : "—";
  const calendarMetricLabels = {
    habits: "Әдеттер",
    goals: "Мақсаттар",
    diary: "Күнделік",
    mood: "Көңіл күй",
  };
  const calendarValue = (date: string) =>
    calendarMetric === "habits"
      ? data.logs.filter((x) => x.log_date === date).length
      : calendarMetric === "goals"
        ? data.goalProgress.filter((x) => x.log_date === date && x.progress === 100).length
        : calendarMetric === "diary"
          ? data.diary.filter((x) => x.entry_date === date).length
          : (data.moods.find((x) => x.log_date === date)?.mood ?? 0);
  const calendarLevel = (date: string) =>
    calendarMetric === "mood"
      ? calendarValue(date)
        ? Math.ceil(((calendarValue(date) as number) * 4) / 5)
        : 0
      : Math.min(calendarValue(date) as number, 4);
  const calendarDescription = (date: string) =>
    calendarMetric === "mood"
      ? `${date}: ${calendarValue(date) ? `${calendarValue(date)}/5 көңіл күй` : "көңіл күй белгіленбеген"}`
      : `${date}: ${calendarValue(date)} ${calendarMetricLabels[calendarMetric].toLowerCase()}`;
  const selectedCalendarValue = calendarValue(selectedDay);
  const selectedRingValue =
    calendarMetric === "mood"
      ? periodMoodAverage === "—"
        ? 0
        : Number(periodMoodAverage) * 20
      : Math.min(100, (selectedCalendarValue as number) * 20);
  const shiftCalendar = (delta: number) => {
    if (calendarMode === "week") {
      const d = new Date(`${selectedDay}T12:00:00`);
      d.setDate(d.getDate() + delta);
      setSelectedDay(dateString(d));
      setCalendarYear(d.getFullYear());
      setCalendarMonth(d.getMonth());
      return;
    }
    if (calendarMode === "year") {
      changeCalendarYear(delta);
      return;
    }
    const d = new Date(calendarYear, calendarMonth + delta, 1);
    setCalendarYear(d.getFullYear());
    setCalendarMonth(d.getMonth());
    setSelectedDay(dateString(d));
  };
  const chooseDay = (date: string) => {
    const d = new Date(`${date}T12:00:00`);
    setSelectedDay(date);
    setCalendarYear(d.getFullYear());
    setCalendarMonth(d.getMonth());
  };
  const todayLogs = data.logs.filter((x) => x.log_date === today);
  const currentMood = data.moods.find((x) => x.log_date === today);
  const todayGoals = data.goals.filter((g) => g.goal_date === today);
  const title = sections.find((x) => x.path === section)?.title ?? "Жалпы шолу";
  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["day"] });
    await qc.invalidateQueries({ queryKey: ["overview"] });
  }
  async function mutate(work: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    try {
      const r = await work();
      if (r.error) throw r.error;
      await refresh();
      toast.success("Сақталды ♡");
      return true;
    } catch {
      toast.error("Сақтау мүмкін болмады. Қайта көріңіз.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("title")).trim();
    if (!name) return;
    let ok = false;
    if (section === "/diary" || section === "/dashboard")
      ok = await mutate(() =>
        supabase.from("diary_entries").insert({
          user_id: data.uid,
          title: name,
          content: String(f.get("content") ?? ""),
          entry_date: today,
        }),
      );
    if (section === "/habits")
      ok = await mutate(() => supabase.from("habits").insert({ user_id: data.uid, title: name }));
    if (section === "/goals")
      ok = await mutate(async () => {
        const created = await supabase
          .from("goals")
          .insert({ user_id: data.uid, title: name, goal_date: today })
          .select("id")
          .single();
        if (created.error) return created;
        return supabase
          .from("goal_progress_logs")
          .upsert(
            { goal_id: created.data.id, user_id: data.uid, log_date: today, progress: 0 },
            { onConflict: "goal_id,log_date" },
          );
      });
    if (section === "/shared")
      ok = await mutate(() =>
        db.from("shared_tasks").insert({ user_id: data.uid, title: name, is_shared: f.get("is_shared") === "on" }),
      );
    if (ok) setModal(false);
  }
  async function saveGoalProgress(id: string, progress: number) {
    return mutate(async () => {
      const updated = await supabase.from("goals").update({ progress }).eq("id", id);
      if (updated.error) return updated;
      return supabase
        .from("goal_progress_logs")
        .upsert(
          { goal_id: id, user_id: data.uid, log_date: today, progress },
          { onConflict: "goal_id,log_date" },
        );
    });
  }
  async function toggleHabit(id: string) {
    const log = todayLogs.find((x) => x.habit_id === id);
    await mutate(() =>
      log
        ? supabase.from("habit_logs").delete().eq("id", log.id)
        : supabase.from("habit_logs").insert({ user_id: data.uid, habit_id: id, log_date: today }),
    );
  }
  async function saveMood() {
    await mutate(() =>
      supabase
        .from("mood_logs")
        .upsert(
          { user_id: data.uid, mood, note, log_date: today },
          { onConflict: "user_id,log_date" },
        ),
    );
  }
  function habitList() {
    return data.habits.length ? (
      <div className="item-list">
        {data.habits.map((h) => (
          <div className="habit-row" key={h.id}>
            <Button
              variant="outline"
              size="icon"
              disabled={busy}
              aria-label={`${h.title} ${todayLogs.some((l) => l.habit_id === h.id) ? "белгісін алып тастау" : "орындау"}`}
              className={todayLogs.some((l) => l.habit_id === h.id) ? "check-done" : ""}
              onClick={() => toggleHabit(h.id)}
            >
              {todayLogs.some((l) => l.habit_id === h.id) && <Check />}
            </Button>
            <span>{h.title}</span>
            {section === "/habits" && (
              <Button
                variant="ghost"
                size="icon"
                disabled={busy}
                title="Жою"
                aria-label={`${h.title} жою`}
                onClick={() => mutate(() => supabase.from("habits").delete().eq("id", h.id))}
              >
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
      </div>
    ) : (
      <Empty text="Бір кішкентай әдеттен баста." />
    );
  }
  function diaryList() {
    return data.diary.length ? (
      <div className="diary-grid">
        {data.diary.map((d) => (
          <article className="entry-card" key={d.id}>
            <div className="entry-date">
              {kazakhDate(new Date(d.entry_date + "T12:00"), "date")}
              <Button
                variant="ghost"
                size="icon"
                title="Жою"
                aria-label={`${d.title} жою`}
                disabled={busy}
                onClick={() => mutate(() => supabase.from("diary_entries").delete().eq("id", d.id))}
              >
                <Trash2 />
              </Button>
            </div>
            <h3>{d.title}</h3>
            <p>{d.content}</p>
          </article>
        ))}
      </div>
    ) : (
      <Empty text="Бүгінгі ойларыңды қағазға түсір." />
    );
  }
  return (
    <div className="workspace">
      <aside className={`sidebar ${mobile ? "sidebar-open" : ""}`}>
        <Link to="/dashboard" className="wordmark">
          day by day <Heart size={19} />
        </Link>
        <span className="sidebar-tagline">Өзіме уақыт</span>
        <nav>
          {sections.map((s) => {
            const Icon = icons[s.icon];
            return (
              <Button
                asChild
                key={s.path}
                variant="ghost"
                className={`nav-link ${section === s.path ? "nav-active" : ""}`}
              >
                <Link to={s.path} onClick={() => setMobile(false)}>
                  <Icon />
                  {s.title}
                </Link>
              </Button>
            );
          })}
          {data.admin && (
            <Button
              asChild
              variant="ghost"
              className={`nav-link ${section === "/admin" ? "nav-active" : ""}`}
            >
              <Link to="/admin">
                <Shield />
                Жалпы шолу
              </Link>
            </Button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <Flower2 />
          <p>
            Әр күн — өзіңді
            <br />
            қайта табуға мүмкіндік.
          </p>
          <div className="account">
            <span className="avatar">{(data.profile?.display_name || "М").slice(0, 1)}</span>
            <div>
              <strong>{data.profile?.display_name || "Менің профилім"}</strong>
              <small>Менің кеңістігім</small>
            </div>
            <Button variant="ghost" size="icon" title="Шығу" aria-label="Шығу" onClick={signOut}>
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="workspace-header">
          <div className="mobile-heading">
            <Button
              variant="ghost"
              size="icon"
              aria-label={mobile ? "Мәзірді жабу" : "Мәзірді ашу"}
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? <X /> : <Menu />}
            </Button>
            <span>{title}</span>
          </div>
          <span className="header-date">{kazakhDate()}</span>
          <span className="header-motto">
            Өзіңе мейірімді бол <Heart size={14} />
          </span>
        </header>
        <main className="workspace-body">
          {section === "/dashboard" ? (
            <>
              <section className="welcome-band">
                <img src={botanical.url} alt="Гүлдер" />
                <div>
                  <span className="eyebrow">БҮГІН — ЖАҢА МҮМКІНДІК</span>
                  <h1>
                    Сәлем, {data.profile?.display_name || "досым"} <span>♡</span>
                  </h1>
                  <p>Асықпа. Өз ырғағыңмен гүлде.</p>
                  <Button onClick={() => setModal(true)}>
                    Ойымды жазу
                    <BookOpen />
                  </Button>
                </div>
              </section>
              <div className="section-heading">
                <h2>Бүгін өзің үшін</h2>
                <span>{today}</span>
              </div>
              <div className="metric-grid">
                <Metric
                  icon={<Leaf />}
                  value={`${todayLogs.length} / ${data.habits.length}`}
                  label="Орындалған әдет"
                />
                <Metric
                  icon={<Target />}
                  value={String(todayGoals.filter((g) => g.progress === 100).length)}
                  label="Орындалған мақсат"
                />
                <Metric
                  icon={<BookOpen />}
                  value={String(data.diary.filter((d) => d.entry_date === today).length)}
                  label="Күнделік жазбасы"
                />
                <Metric
                  icon={<Heart />}
                  value={currentMood ? (moods[currentMood.mood - 1] ?? "—") : "—"}
                  label="Бүгінгі көңіл-күй"
                />
              </div>
              <div className="dashboard-columns">
                <section>
                  <div className="section-heading">
                    <h2>Менің әдеттерім</h2>
                    <Button variant="link" asChild>
                      <Link to="/habits">
                        Барлығы
                        <ArrowRight />
                      </Link>
                    </Button>
                  </div>
                  {habitList()}
                </section>
                <section>
                  <div className="section-heading">
                    <h2>Қалай сезініп тұрсың?</h2>
                  </div>
                  <MoodPicker mood={mood} setMood={setMood} />
                  <Button variant="outline" className="mt-4" disabled={busy} onClick={saveMood}>
                    Көңіл-күйді сақтау
                    <Heart />
                  </Button>
                </section>
              </div>
              <div className="section-heading">
                <h2>Соңғы ойларым</h2>
                <Button variant="link" asChild>
                  <Link to="/diary">
                    Күнделікке өту
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
              {diaryList()}
            </>
          ) : (
            <>
              <div
                className={`page-heading ${["/diary", "/habits", "/goals"].includes(section) ? "cat-themed-heading" : ""}`}
              >
                <div>
                  <span className="eyebrow">МЕНІҢ КЕҢІСТІГІМ</span>
                  <h1>{title}</h1>
                  <p>
                    {section === "/diary"
                      ? "Айтылмаған ойларың да осында орын табады."
                      : section === "/habits"
                        ? "Күн сайын кішкентай қадам."
                        : section === "/goals"
                          ? "Армандарыңа өз ырғағыңмен жақында."
                          : section === "/mood"
                            ? "Барлық сезімің маңызды."
                            : section === "/shared"
                              ? "Бірге жасалған қадам — үлкен қолдау."
                              : section === "/statistics"
                                ? "Өзіңнің жүріп өткен жолыңа қара."
                                : "Барлық пайдаланушы деректері."}
                  </p>
                </div>
                {["/diary", "/habits", "/goals"].includes(section) && (
                  <svg
                    className="cat-illustration"
                    viewBox="0 0 120 110"
                    role="img"
                    aria-label="Қызғылт мысық"
                  >
                    <path
                      className="cat-tail"
                      d="M91 81c23 1 26-22 12-28-8-3-13 4-9 9 2 3 7 2 8-1"
                    />
                    <path
                      className="cat-fur"
                      d="M22 48 18 15l26 16c10-4 23-4 33 0l25-16-3 34c8 10 11 22 8 34-4 16-19 23-47 23S17 98 13 82c-3-12 1-25 9-34Z"
                    />
                    <path className="cat-ear" d="m27 28 15 9-12 8Zm61 0-14 9 12 8Z" />
                    <ellipse className="cat-blush" cx="34" cy="68" rx="9" ry="5" />
                    <ellipse className="cat-blush" cx="87" cy="68" rx="9" ry="5" />
                    <path className="cat-face" d="M42 57v4m36-4v4m-19 4 3 3 3-3m-3 3c-4 8-11 8-15 3m15-3c4 8 11 8 15 3" />
                    <path className="cat-whiskers" d="m12 65-9-2m10 8-9 2m103-8 9-2m-10 8 9 2" />
                    <path className="cat-heart" d="M91 15c-5-8-17 0 0 13 17-13 5-21 0-13Z" />
                  </svg>
                )}
                {section === "/shared" && (
                  <Button onClick={() => setModal(true)}>
                    <Plus />
                    Тапсырма қосу
                  </Button>
                )}
                {["/diary", "/habits", "/goals", "/mood"].includes(section) && (
                  <div className="page-actions">
                    {["/diary", "/habits", "/goals"].includes(section) && (
                      <Button onClick={() => setModal(true)}>
                        <Plus />
                        {section === "/diary"
                          ? "Жаңа жазба"
                          : section === "/habits"
                            ? "Әдет қосу"
                            : "Мақсат қосу"}
                      </Button>
                    )}
                    <Button variant="outline" asChild>
                      <Link
                        to="/statistics"
                        search={{
                          metric:
                            section === "/diary"
                              ? "diary"
                              : section === "/habits"
                                ? "habits"
                                : section === "/goals"
                                  ? "goals"
                                  : "mood",
                        }}
                      >
                        Статистика
                        <ArrowRight />
                      </Link>
                    </Button>
                  </div>
                )}
              </div>
              {section === "/diary" && <div className="cat-themed-page">{diaryList()}</div>}
              {section === "/habits" && (
                <div className="cat-themed-page">
                  <div className="progress-summary cat-progress-summary">
                    <strong>{completionRate(todayLogs.length, data.habits.length)}%</strong>
                    <span>Бүгінгі әдеттерің орындалды</span>
                    <progress value={todayLogs.length} max={Math.max(data.habits.length, 1)} />
                  </div>
                  {habitList()}
                </div>
              )}
              {section === "/goals" &&
                (todayGoals.length ? (
                  <div className="diary-grid cat-themed-page">
                    {todayGoals.map((g) => (
                      <article className="entry-card" key={g.id}>
                        <div className="entry-date">
                          <Target />
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`${g.title} жою`}
                            disabled={busy}
                            onClick={() =>
                              mutate(() => supabase.from("goals").delete().eq("id", g.id))
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        <h3>{g.title}</h3>
                        <label className="goal-label">
                          Прогресс <strong>{g.progress}%</strong>
                          <input
                            aria-label={`${g.title} прогресс`}
                            type="range"
                            min={0}
                            max={100}
                            step={10}
                            value={g.progress}
                            disabled={busy}
                            onChange={(e) => {
                              void saveGoalProgress(g.id, Number(e.target.value));
                            }}
                          />
                        </label>
                        {g.progress === 100 && <span className="form-success">Орындалды ♡</span>}
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty text="Алғашқы мақсатыңды қос." />
                ))}
              {section === "/mood" && (
                <>
                  <section className="mood-section">
                    <h2>Бүгін көңіл-күйің қалай?</h2>
                    <MoodPicker mood={mood} setMood={setMood} />
                    <label>
                      Өзіңе бір ауыз сөз
                      <textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Бүгін мен..."
                        maxLength={5000}
                      />
                    </label>
                    <Button disabled={busy} onClick={saveMood}>
                      Сақтау
                      <Heart />
                    </Button>
                    {currentMood && (
                      <p className="form-success">
                        Бүгінгі көңіл-күй сақталған: {moodLabels[currentMood.mood - 1]}
                      </p>
                    )}
                  </section>
                  <h2 className="history-heading">Сезімдер күнтізбесі</h2>
                  <div className="item-list">
                    {data.moods
                      .slice()
                      .reverse()
                      .map((m) => (
                        <div className="mood-history" key={m.id}>
                          <span className="mood-emoji">{moods[m.mood - 1]}</span>
                          <div>
                            <strong>{moodLabels[m.mood - 1]}</strong>
                            <p>{m.note}</p>
                          </div>
                          <small>{m.log_date}</small>
                        </div>
                      ))}
                  </div>
                </>
              )}
              {section === "/shared" && (
                <div className="shared-page">
                  <div className="shared-overview-grid">
                  <section className="social-panel">
                    <form className="friends-search" onSubmit={async (e) => { e.preventDefault(); const result = await db.rpc("search_friends", { _query: friendQuery }); if (result.error) { toast.error("Досты іздеу үшін Supabase SQL жаңартуын іске қос."); return; } setFriendResults(result.data ?? []); }}>
                      <Search />
                      <input value={friendQuery} onChange={e => setFriendQuery(e.target.value)} placeholder="Досыңды іздеу..." />
                      <Button type="submit">Іздеу</Button>
                    </form>
                    {friendResults.length > 0 && <div className="friend-search-results">{friendResults.map(person => <div className="social-row" key={person.id}><span>{person.display_name}</span><Button onClick={async()=>{const r=await db.rpc("send_friend_request",{_recipient:person.id});if(r.error)toast.error("Сұраныс жіберілмеді");else {toast.success("Достық сұранысы жіберілді");setFriendResults([]);void loadSocialData();}}}>Достық сұранысын жіберу</Button></div>)}</div>}
                    <nav className="social-tabs" aria-label="Достар бөлімдері">
                      <button type="button" className={socialTab === "friends" ? "active" : ""} onClick={() => setSocialTab("friends")}><Users/> Достар <span>{friendships.filter(f=>f.status==="accepted").length}</span></button>
                      <button type="button" className={socialTab === "requests" ? "active" : ""} onClick={() => setSocialTab("requests")}><Heart/> Сұраныстар <span>{friendships.filter(f=>f.addressee_id===data.uid&&f.status==="pending").length}</span></button>
                      <button type="button" className={socialTab === "invites" ? "active" : ""} onClick={() => setSocialTab("invites")}><ArrowRight/> Шақырулар</button>
                    </nav>
                    {socialTab === "friends" && <div className="friend-cards">
                    {friendships.filter(f=>f.status==="accepted").map(f=>{
                      const friendId=f.requester_id===data.uid?f.addressee_id:f.requester_id;
                      const sharedTasks=data.tasks.filter(t=>t.user_id===friendId||data.members.some(m=>m.task_id===t.id&&m.user_id===friendId));
                      const completedCount=sharedTasks.filter(t=>t.user_id===friendId?t.completed:data.members.some(m=>m.task_id===t.id&&m.user_id===friendId&&m.completed)).length;
                      const friendDone=sharedTasks.filter(t=>t.user_id===friendId?t.completed:data.members.some(m=>m.task_id===t.id&&m.user_id===friendId&&m.completed));
                      const progress=sharedTasks.length?Math.round(completedCount/sharedTasks.length*100):0;
                      return <article className="friend-card" key={f.id}>
                        <div className="friend-card-heading"><span className="friend-avatar">{(friendNames[friendId] ?? "Д").slice(0,1).toUpperCase()}</span><span className="friend-name-wrap"><strong>{friendNames[friendId] ?? "Дос"}</strong><small>Бірге дамимыз!</small></span><span className="friend-more">•••</span></div>
                        <p>Ортақ тапсырмалар: {sharedTasks.length} <b>{progress}%</b></p>
                        <progress value={progress} max={100}/>
                        <div className="friend-card-actions"><Button variant="secondary" onClick={async()=>{const friendTask=sharedTasks.find(t=>t.user_id===friendId&&t.is_shared!==false&&data.members.some(m=>m.task_id===t.id&&m.user_id===data.uid));if(!friendTask){toast.error("Орындауға ортақ тапсырма жоқ.");return;}const mine=data.members.find(m=>m.task_id===friendTask.id&&m.user_id===data.uid);const r=await db.rpc("complete_shared_task",{_task:friendTask.id,_completed:!mine?.completed});if(r.error)toast.error("Тапсырма күйін өзгерту мүмкін болмады");else {toast.success(mine?.completed?"Белгі қайта алынды":"Тапсырма орындалды деп белгіленді");void refresh();}}}><Check/> Орындадым деп белгілеу</Button><Button variant="outline" className="friend-stats-button" aria-label="Дос статистикасы" onClick={()=>setSelectedFriendStats(selectedFriendStats===friendId?null:friendId)}><ChartNoAxesCombined/></Button></div>
                        {selectedFriendStats===friendId&&<div className="friend-stats-detail">
                          <strong>{friendNames[friendId] ?? "Дос"}: {completedCount} тапсырма орындалды</strong>
                          {friendDone.length?friendDone.map(t=>{
                            const memberLog=data.members.find(m=>m.task_id===t.id&&m.user_id===friendId);
                            const doneAt=t.user_id===friendId?t.completed_at:memberLog?.completed_at;
                            return <div className="friend-done-row" key={t.id}><span>{t.title}</span><small>{doneAt?new Date(doneAt).toLocaleDateString("kk-KZ"):"Күні белгісіз"}</small></div>;
                          }):<p>Әзірге орындалған ортақ тапсырма жоқ.</p>}
                        </div>}
                      </article>;
                    })}
                    {!friendships.some(f=>f.status==="accepted")&&<p className="social-empty">Досыңды іздеп, бірге дамуды баста ♡</p>}
                    </div>}
                    {socialTab === "requests" && <div className="social-request-list">
                      {friendships.filter(f=>f.addressee_id===data.uid&&f.status==="pending").map(f=><div className="social-row" key={f.id}><span>{friendNames[f.requester_id] ?? "Дос"}</span><Button onClick={async()=>{await db.rpc("respond_friend_request",{_id:f.id,_accept:true});void loadSocialData();}}>Қабылдау</Button><Button variant="outline" onClick={async()=>{await db.rpc("respond_friend_request",{_id:f.id,_accept:false});void loadSocialData();}}>Бас тарту</Button></div>)}
                      {!friendships.some(f=>f.addressee_id===data.uid&&f.status==="pending")&&<p className="social-empty">Әзірге жаңа сұраныс жоқ.</p>}
                    </div>}
                    {socialTab === "invites" && <div className="social-request-list">
                      {taskInvites.filter(i=>i.recipient_id===data.uid&&i.status==="pending").map(i=><div className="social-row" key={i.id}><span>{friendNames[i.sender_id] ?? "Дос"} ортақ тапсырмаға шақырды</span><Button onClick={async()=>{const r=await db.rpc("respond_task_invite",{_id:i.id,_accept:true});if(r.error)toast.error("Шақыру қабылданбады");void loadSocialData();void refresh();}}>Қабылдау</Button><Button variant="outline" onClick={async()=>{await db.rpc("respond_task_invite",{_id:i.id,_accept:false});void loadSocialData();}}>Бас тарту</Button></div>)}
                      {!taskInvites.some(i=>i.recipient_id===data.uid&&i.status==="pending")&&<p className="social-empty">Әзірге тапсырма шақыруы жоқ.</p>}
                    </div>}
                  </section>
                  <aside className="together-panel">
                    <h2><Heart/> Бірге даму</h2>
                    <div className="together-metric"><span>🔥</span><div><strong>{data.members.filter(m=>m.completed).length} күн</strong><small>Бірге орындалған қадамдар</small></div></div>
                    <div className="together-metric"><span>🏆</span><div><strong>{data.tasks.filter(t=>t.completed).length + data.members.filter(m=>m.completed).length}</strong><small>Орындалған тапсырма</small></div></div>
                    <h3>Ортақ мақсат</h3><p>Бір-біріңе тапсырма беріп, орындалуын бақыла.</p>
                    <div className="together-highlight"><ChartNoAxesCombined/><span><b>Достың белсенділігі</b><small>{data.members.filter(m=>m.completed).length} тапсырма орындалды</small></span><span>›</span></div>
                  </aside>
                  </div>
                  <section className="friends-invite-banner">
                    <div className="friends-invite-code">
                      <h3><span>↗</span> Шақыру коды</h3>
                      <p>Ортақ тапсырмаға қосу үшін досыңа кодты жібер</p>
                      <div className="friends-code-row"><code>{data.tasks.find(t=>t.user_id===data.uid&&t.is_shared!==false)?.invite_code ?? "Алдымен ортақ тапсырма қос"}</code><Button variant="outline" aria-label="Шақыру кодын көшіру" onClick={async()=>{const code=data.tasks.find(t=>t.user_id===data.uid&&t.is_shared!==false)?.invite_code;if(!code){toast.error("Алдымен ортақ тапсырма қос.");return;}try{await navigator.clipboard.writeText(code);toast.success("Шақыру коды көшірілді");}catch{toast.error("Кодты көшіру мүмкін болмады");}}}><Copy/></Button><Button onClick={async()=>{const code=data.tasks.find(t=>t.user_id===data.uid&&t.is_shared!==false)?.invite_code;if(!code){toast.error("Алдымен ортақ тапсырма қос.");return;}try{await navigator.share({title:"Day by day",text:"Ортақ тапсырмама қосылу коды: "+code});}catch{try{await navigator.clipboard.writeText(code);toast.success("Шақыру коды көшірілді");}catch{toast.error("Бөлісу мүмкін болмады");}}}}><ArrowRight/> Сілтеме жіберу</Button></div>
                    </div>
                    <div className="friends-invite-note"><span>♡</span><em>Бірге — әрқашан<br/>жақсы ♡</em></div>
                  </section>
                  <form
                    className="invite-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const input = e.currentTarget;
                      const code = String(new FormData(input).get("code")).trim();
                      const ok = await mutate(() =>
                        supabase.rpc("join_shared_task", { _code: code }),
                      );
                      if (ok) input.reset();
                    }}
                  >
                    <label htmlFor="invite">Ортақ тапсырмаға қосылу коды</label>
                    <div>
                      <input id="invite" name="code" required placeholder="Шақыру кодын енгіз" />
                      <Button variant="outline" disabled={busy}>
                        Қосылу
                        <Users />
                      </Button>
                    </div>
                  </form>
                  {data.tasks.length ? (
                    <div className="diary-grid">
                      {data.tasks.map((t) => {
                        const mine = t.user_id === data.uid;
                        const member = data.members.find(
                          (m) => m.task_id === t.id && m.user_id === data.uid,
                        );
                        const members = data.members.filter((m) => m.task_id === t.id);
                        return (
                          <article className="entry-card" key={t.id}>
                            <div className="entry-date">
                              <Users />
                              <span>{t.is_shared === false ? "Жеке тапсырма" : `${members.length + 1} қатысушы`}</span>
                            </div>
                            <h3>{t.title}</h3>
                            <p>
                              {t.is_shared === false ? (t.completed ? "Орындалды" : "Орындалмаған") : `${members.filter((m) => m.completed).length + (t.completed ? 1 : 0)} `}
                              {t.is_shared === false ? null : " "}
                              {t.is_shared === false ? null : "қатысушы орындады"}
                            </p>
                            <Button
                              variant={
                                (mine ? t.completed : member?.completed) ? "secondary" : "outline"
                              }
                              disabled={busy}
                              onClick={() =>
                                mutate(() => db.rpc("complete_shared_task", { _task:t.id, _completed:!(mine?t.completed:member?.completed) }))
                              }
                            >
                              <Check />
                              {(mine ? t.completed : member?.completed)
                                ? "Мен орындадым"
                                : "Орындадым деп белгілеу"}
                            </Button>
                            {t.completed && <small>Орындады: {(t.completed_by ? friendNames[t.completed_by] : null) ?? (mine ? data.profile.display_name : "Қатысушы")} · {t.completed_at ? new Date(t.completed_at).toLocaleString("kk-KZ") : "уақыты белгісіз"}</small>}
                            {mine && t.is_shared !== false && friendships.filter(f=>f.status==="accepted").map(f=>{const id=f.requester_id===data.uid?f.addressee_id:f.requester_id;return <Button key={id} variant="ghost" onClick={async()=>{const r=await db.rpc("invite_friend_to_task",{_task:t.id,_friend:id});if(r.error)toast.error("Шақыру жіберілмеді");else toast.success("Тапсырмаға шақыру жіберілді");}}>{friendNames[id] ?? "Досқа шақыру"} шақыру</Button>;})}
                            {mine && (
                              <div className="task-actions">
                                <Button
                                  variant="ghost"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(t.invite_code);
                                      toast.success("Шақыру коды көшірілді");
                                    } catch {
                                      toast.error("Кодты көшіру мүмкін болмады");
                                    }
                                  }}
                                >
                                  <Copy />
                                  Шақыру кодын көшіру
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`${t.title} жою`}
                                  disabled={busy}
                                  onClick={() =>
                                    mutate(() =>
                                      supabase.from("shared_tasks").delete().eq("id", t.id),
                                    )
                                  }
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <Empty text="Бірге орындайтын тапсырма қос немесе шақыру кодын енгіз." />
                  )}
                </div>
              )}
              {section === "/statistics" && (
                <div className="statistics-page">
                  <section className="statistics-section calendar-section">
                    <div className="stats-section-heading">
                      <div>
                        <h2>Күнтізбе</h2>
                        <p>
                          {calendarMode === "week"
                            ? "Таңдалған аптаның күндері"
                            : calendarMode === "month"
                              ? "Таңдалған айдың күндері"
                              : "Жылды шолу"}
                        </p>
                      </div>
                      <div className="calendar-controls">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Алдыңғы кезең"
                          onClick={() => shiftCalendar(-1)}
                        >
                          <ChevronLeft />
                        </Button>
                        <strong>
                          {calendarMode === "year"
                            ? calendarYear
                            : calendarMode === "month"
                              ? `${["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"][calendarMonth]} ${calendarYear}`
                              : formatCalendarDate(selectedDate)}
                        </strong>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Келесі кезең"
                          onClick={() => shiftCalendar(1)}
                        >
                          <ChevronRight />
                        </Button>
                      </div>
                    </div>
                    <div className="calendar-shell">
                      <div className="calendar-main">
                        <div
                          className="calendar-filters"
                          role="tablist"
                          aria-label="Күнтізбе кезеңі"
                        >
                          {(
                            [
                              ["week", "Апта"],
                              ["month", "Ай"],
                              ["year", "Жыл"],
                            ] as const
                          ).map(([mode, label]) => (
                            <Button
                              key={mode}
                              type="button"
                              role="tab"
                              aria-selected={calendarMode === mode}
                              variant={calendarMode === mode ? "secondary" : "ghost"}
                              onClick={() => {
                                setCalendarMode(mode);
                                if (mode === "year")
                                  setCalendarYear(
                                    new Date(`${selectedDay}T12:00:00`).getFullYear(),
                                  );
                                if (mode === "month" || mode === "week") {
                                  const d = new Date(`${selectedDay}T12:00:00`);
                                  setCalendarYear(d.getFullYear());
                                  setCalendarMonth(d.getMonth());
                                }
                              }}
                            >
                              {label}
                            </Button>
                          ))}
                        </div>
                        <div
                          className="calendar-metric-filters"
                          role="tablist"
                          aria-label="Күнтізбе деректерінің сүзгісі"
                        >
                          {Object.entries(calendarMetricLabels).map(([key, label]) => (
                            <Button
                              key={key}
                              type="button"
                              role="tab"
                              aria-selected={calendarMetric === key}
                              variant={calendarMetric === key ? "secondary" : "ghost"}
                              onClick={() => setCalendarMetric(key as typeof calendarMetric)}
                            >
                              {label}
                            </Button>
                          ))}
                        </div>
                        {calendarMode === "week" && (
                          <div className="week-strip">
                            {Array.from({ length: 7 }, (_, i) => {
                              const d = new Date(`${rangeStart}T12:00:00`);
                              d.setDate(d.getDate() + i);
                              const date = dateString(d);
                              const count = calendarValue(date);
                              return (
                                <button
                                  type="button"
                                  title={calendarDescription(date)}
                                  className={`week-chip heat-${calendarLevel(date)} ${selectedDay === date ? "week-chip-selected" : ""}`}
                                  aria-pressed={selectedDay === date}
                                  key={date}
                                  onClick={() => chooseDay(date)}
                                >
                                  <span>{kazakhDate(d, "short")}</span>
                                  <strong>{d.getDate()}</strong>
                                  <small>
                                    {calendarMetric === "mood"
                                      ? count
                                        ? `${count}/5 көңіл күй`
                                        : "—"
                                      : `${count} ${calendarMetricLabels[calendarMetric].toLowerCase()}`}
                                  </small>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {calendarMode === "month" && (
                          <div
                            className="annual-calendar month-calendar"
                            role="grid"
                            aria-label={`${calendarYear} жылғы ай күнтізбесі`}
                          >
                            <div className="calendar-weekday">Дс</div>
                            <div className="calendar-weekday">Сс</div>
                            <div className="calendar-weekday">Ср</div>
                            <div className="calendar-weekday">Бс</div>
                            <div className="calendar-weekday">Жм</div>
                            <div className="calendar-weekday">Сб</div>
                            <div className="calendar-weekday">Жс</div>
                            {monthCellsFor(calendarYear, calendarMonth).map((day, index) => {
                              if (day === null)
                                return <span className="calendar-empty" key={`empty-${index}`} />;
                              const date = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                              const count = calendarValue(date);
                              return (
                                <button
                                  type="button"
                                  role="gridcell"
                                  aria-selected={selectedDay === date}
                                  aria-label={calendarDescription(date)}
                                  title={calendarDescription(date)}
                                  className={`calendar-day heat-${calendarLevel(date)} ${selectedDay === date ? "calendar-day-selected" : ""}`}
                                  key={date}
                                  onClick={() => chooseDay(date)}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {calendarMode === "year" && (
                          <div className="year-calendar">
                            {Array.from({ length: 12 }, (_, month) => (
                              <section className="mini-month" key={month}>
                                <h3>
                                  {
                                    [
                                      "Қаңтар",
                                      "Ақпан",
                                      "Наурыз",
                                      "Сәуір",
                                      "Мамыр",
                                      "Маусым",
                                      "Шілде",
                                      "Тамыз",
                                      "Қыркүйек",
                                      "Қазан",
                                      "Қараша",
                                      "Желтоқсан",
                                    ][month]
                                  }
                                </h3>
                                <div className="mini-month-grid">
                                  {["Дс", "Сс", "Ср", "Бс", "Жм", "Сб", "Жс"].map((day) => (
                                    <span className="mini-weekday" key={day}>
                                      {day}
                                    </span>
                                  ))}
                                  {monthCellsFor(calendarYear, month).map((day, index) => {
                                    if (day === null)
                                      return <span className="mini-empty" key={`empty-${index}`} />;
                                    const date = `${calendarYear}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                                    const count = calendarValue(date);
                                    return (
                                      <button
                                        type="button"
                                        title={calendarDescription(date)}
                                        aria-label={calendarDescription(date)}
                                        aria-pressed={selectedDay === date}
                                        className={`mini-day heat-${calendarLevel(date)} ${selectedDay === date ? "calendar-day-selected" : ""}`}
                                        key={date}
                                        onClick={() => chooseDay(date)}
                                      >
                                        {day}
                                      </button>
                                    );
                                  })}
                                </div>
                              </section>
                            ))}
                          </div>
                        )}
                      </div>
                      <aside className="calendar-completion">
                        <div
                          className="completion-ring"
                          style={{
                            background: `conic-gradient(var(--primary) ${selectedRingValue}%,var(--secondary) ${selectedRingValue}%)`,
                          }}
                        >
                          <span>
                            {calendarMetric === "mood"
                              ? periodMoodAverage === "—"
                                ? "—"
                                : `${periodMoodAverage}/5`
                              : selectedCalendarValue}
                          </span>
                        </div>
                        <p>
                          {calendarMetric === "mood"
                            ? "Орташа көңіл күй"
                            : `${kazakhDate(selectedDate, "short")} · ${calendarMetricLabels[calendarMetric].toLowerCase()}`}
                        </p>
                      </aside>
                    </div>
                    <div className="calendar-legend">
                      <span>Әрекет жоқ</span>
                      {[0, 1, 2, 3, 4].map((level) => (
                        <i
                          className={`heat-${level}`}
                          key={level}
                          title={level === 0 ? "Әрекет жоқ" : `${level} белсенділік деңгейі`}
                        />
                      ))}
                      <span>
                        {calendarMetric === "mood"
                          ? "Көңіл күй деңгейі"
                          : `Белсенділік деңгейі · ${calendarMetricLabels[calendarMetric].toLowerCase()}`}
                      </span>
                    </div>
                  </section>
                  <section className="day-history">
                    <h2>{kazakhDate(selectedDate, "date")} — таңдалған күн</h2>
                    <div className="history-columns">
                      <div>
                        <h3>
                          Әдеттер{" "}
                          <small>
                            {selectedLogs.length} / {selectedHabits.length} орындалды
                          </small>
                        </h3>
                        {selectedHabits.length ? (
                          <div className="item-list">
                            {selectedHabits.map((h) => {
                              const done = selectedLogs.some((log) => log.habit_id === h.id);
                              return (
                                <div className="habit-row" key={h.id}>
                                  <span>{h.title}</span>
                                  <strong className={done ? "form-success" : ""}>
                                    {done ? "Орындалды" : "Орындалмады"}
                                  </strong>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <Empty text="Бұл күні әдеттер әлі қосылмаған." />
                        )}
                      </div>
                      <div>
                        <h3>
                          Мақсаттар <small>{selectedGoalsDone} орындалды</small>
                        </h3>
                        {dayGoals.length ? (
                          <div className="item-list">
                            {dayGoals.map((g) => {
                              const snapshot = goalProgressAt(g.id, selectedDay);
                              return (
                                <div className="goal-history-row" key={g.id}>
                                  <span>{g.title}</span>
                                  {snapshot ? (
                                    <strong>
                                      {snapshot.progress === 100
                                        ? "Орындалды"
                                        : `${snapshot.progress}%`}
                                    </strong>
                                  ) : (
                                    <small>Прогресс белгіленбеген</small>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <Empty text="Бұл күні мақсаттар жоқ." />
                        )}
                      </div>
                      <div>
                        <h3>Күнделік</h3>
                        <div className="day-summary-value">
                          {selectedDiary.length ? "Бар" : "Жоқ"}
                          {selectedDiary.length > 1 && (
                            <small> · {selectedDiary.length} жазба</small>
                          )}
                        </div>
                      </div>
                      <div>
                        <h3>Көңіл күй</h3>
                        {selectedMood ? (
                          <div className="goal-history-row">
                            <strong>{moodLabels[selectedMood.mood - 1]}</strong>
                            <span>{selectedMood.note || "Ескертпе жоқ."}</span>
                          </div>
                        ) : (
                          <Empty text="Белгі қойылмаған." />
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              )}
              {section === "/admin" &&
                (data.admin ? (
                  <AdminPanel tab={adminTab} setTab={setAdminTab} />
                ) : (
                  <Empty text="Бұл бет тек әкімшіге арналған." />
                ))}
            </>
          )}
          <footer className="workspace-footer">
            day by day ♡ <span>Кішкентай қадамдарың да маңызды.</span>
          </footer>
        </main>
      </div>
      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {section === "/habits"
                ? "Жаңа әдет"
                : section === "/goals"
                  ? "Жаңа мақсат"
                  : section === "/shared"
                    ? "Ортақ тапсырма"
                    : "Жаңа күнделік жазбасы"}
            </DialogTitle>
            <DialogDescription>Өзің үшін тағы бір қадам.</DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="auth-form">
            <label>
              Атауы
              <input name="title" placeholder="Ойыңды осында жаз..." required maxLength={200} />
            </label>
            {section === "/shared" && <label className="task-visibility"><input type="checkbox" name="is_shared" defaultChecked /> Достармен ортақ тапсырма (белгі қойылмаса — жеке)</label>}
            {(section === "/diary" || section === "/dashboard") && (
              <label>
                Ойларым
                <textarea name="content" placeholder="Бүгін мен..." required maxLength={20000} />
              </label>
            )}
            <Button disabled={busy}>
              Сақтау
              <Check />
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <Flower2 />
      <p>{text}</p>
    </div>
  );
}
function Metric({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <article className="metric">
      <span className="metric-icon">{icon}</span>
      <strong>{value}</strong>
      <small>{label}</small>
    </article>
  );
}
function MoodPicker({ mood, setMood }: { mood: number; setMood: (n: number) => void }) {
  return (
    <div className="mood-picker">
      {moods.map((m, i) => (
        <Button
          key={m}
          variant="ghost"
          aria-label={moodLabels[i]}
          aria-pressed={mood === i + 1}
          className={mood === i + 1 ? "mood-selected" : ""}
          onClick={() => setMood(i + 1)}
        >
          <span>{m}</span>
          <small>{moodLabels[i]}</small>
        </Button>
      ))}
    </div>
  );
}
function AdminPanel({ tab, setTab }: { tab: string; setTab: (tab: string) => void }) {
  const { data } = useSuspenseQuery(overviewQuery);
  const today = localDate();
  const tabs = [
    ["profiles", "Пайдаланушылар"],
    ["diary", "Күнделіктер"],
    ["habits", "Әдеттер"],
    ["logs", "Әдет белгілері"],
    ["goals", "Мақсаттар"],
    ["moods", "Көңіл-күй"],
    ["tasks", "Тапсырмалар"],
    ["members", "Қатысушылар"],
  ] as const;
  const rows = data[tab as keyof typeof data] ?? [];
  return (
    <>
      <div className="metric-grid">
        <Metric icon={<Users />} value={String(data.profiles.length)} label="Пайдаланушы" />
        <Metric
          icon={<BookOpen />}
          value={String(data.diary.filter((d) => d.entry_date === today).length)}
          label="Күнделік жазбасы"
        />
        <Metric icon={<Target />} value={String(data.goals.length)} label="Мақсат" />
        <Metric icon={<Heart />} value={String(data.moods.length)} label="Көңіл-күй белгісі" />
      </div>
      <div className="admin-tabs">
        {tabs.map(([id, name]) => (
          <Button key={id} variant={tab === id ? "secondary" : "ghost"} onClick={() => setTab(id)}>
            {name}
          </Button>
        ))}
      </div>
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>Пайдаланушы</th>
              <th>Жазба</th>
              <th>Қосымша мәлімет</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const r = row as unknown as Record<string, unknown>;
              const uid = String(r["user_id"] ?? r["id"]);
              const name = data.profiles.find((p) => p.id === uid)?.display_name ?? uid;
              return (
                <tr key={String(r["id"])}>
                  <td>{name}</td>
                  <td>
                    {String(r["title"] ?? r["display_name"] ?? r["note"] ?? r["log_date"] ?? "—")}
                  </td>
                  <td>
                    {String(
                      r["content"] ??
                        (r["progress"] !== undefined
                          ? `${r["progress"]}%`
                          : r["mood"] !== undefined
                            ? `${r["mood"]} / 5`
                            : r["completed"] !== undefined
                              ? r["completed"]
                                ? "Орындалды"
                                : "Орындалмаған"
                              : (r["created_at"] ?? "—")),
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <Empty text="Әзірге жазба жоқ." />}
      </div>
      <p className="privacy-note">Әкімші панелі тек оқуға арналған. </p>
    </>
  );
}
;

