import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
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
  const [searchingFriends, setSearchingFriends] = useState(false);
  const [friendResults, setFriendResults] = useState<{id:string;display_name:string;avatar_url:string|null}[]>([]);
  const [friendships, setFriendships] = useState<any[]>([]);
  const [taskInvites, setTaskInvites] = useState<any[]>([]);
  const [friendNames, setFriendNames] = useState<Record<string,string>>({});
  const [friendAvatars, setFriendAvatars] = useState<Record<string,string>>({});
  const [socialTab, setSocialTab] = useState<"friends" | "requests" | "invites">("friends");
  const [friendLastSeen, setFriendLastSeen] = useState<Record<string,string|null>>({});
  const [selectedTaskFriends, setSelectedTaskFriends] = useState<string[]>([]);
  const [inviteTaskId, setInviteTaskId] = useState<string | null>(null);
  const [selectedInviteFriends, setSelectedInviteFriends] = useState<string[]>([]);
  const [sharedTask, setSharedTask] = useState(true);
  const [taskView, setTaskView] = useState<"all" | "mine" | "friends">("all");
  const db = supabase as any;
  const today = localDate();
  const auditTime = (value?: string | null) =>
    value
      ? new Date(value).toLocaleString("kk-KZ", { dateStyle: "short", timeStyle: "short" })
      : "уақыты бұрын сақталмаған";
  const auditName = (userId?: string | null) =>
    userId === data.uid ? data.profile.display_name || "Мен" : "Аты көрсетілмеген";
  const acceptedFriendships = [...new Map(friendships
    .filter((friend) => friend.status === "accepted")
    .map((friend) => [friend.requester_id === data.uid ? friend.addressee_id : friend.requester_id, friend])).values()];
  const taskCompletionHistory = data.tasks.filter((task) => task.is_shared !== false).flatMap((task) => [
    ...(task.completed && task.completed_at
      ? [{ task, userId: task.completed_by ?? task.user_id, completedAt: task.completed_at }]
      : []),
    ...data.members
      .filter((member) => member.task_id === task.id && member.completed && member.completed_at)
      .map((member) => ({ task, userId: member.completed_by ?? member.user_id, completedAt: member.completed_at! })),
  ]).sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
  const friendActivity = [
    ...data.tasks
      .filter((task) => task.is_shared !== false && task.created_at && friendNames[task.user_id])
      .map((task) => ({ id: `${task.id}-created`, userId: task.user_id, task, at: task.created_at, action: "қосты" })),
    ...taskCompletionHistory
      .filter((entry) => friendNames[entry.userId])
      .map((entry) => ({ id: `${entry.task.id}-${entry.userId}-${entry.completedAt}`, userId: entry.userId, task: entry.task, at: entry.completedAt, action: "орындады" })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  const loadSocialData = useCallback(async () => {
    const [f, i] = await Promise.all([
      db.from("friendships").select("*").or(`requester_id.eq.${data.uid},addressee_id.eq.${data.uid}`),
      db.rpc("get_task_invites"),
    ]);
    if (!f.error) setFriendships(f.data ?? []);
    if (!i.error) setTaskInvites(i.data ?? []);
    const ids = new Set<string>();
    for (const row of [...(f.data ?? []), ...(i.data ?? [])]) { ids.add(row.requester_id); ids.add(row.addressee_id); ids.add(row.sender_id); ids.add(row.recipient_id); }
    for (const task of data.tasks) ids.add(task.user_id);
    for (const member of data.members) ids.add(member.user_id);
    ids.delete(data.uid);
    if (ids.size) {
      const profiles = await db.rpc("get_social_profiles", { _ids: [...ids] });
      if (!profiles.error) {
        setFriendNames(Object.fromEntries((profiles.data ?? []).map((p:any) => [p.id,p.display_name?.trim() || "Аты көрсетілмеген"])));
        setFriendAvatars(Object.fromEntries((profiles.data ?? []).filter((p:any) => p.avatar_url).map((p:any) => [p.id,p.avatar_url])));
        setFriendLastSeen(Object.fromEntries((profiles.data ?? []).map((p:any) => [p.id,p.last_seen_at ?? null])));
      }
    }
  }, [data.uid, data.tasks, data.members, db]);
  useEffect(() => { if (section === "/shared") void loadSocialData(); }, [section, loadSocialData]);
  useEffect(() => {
    if (section !== "/shared") return;
    const updatePresence = () => {
      if (document.visibilityState === "visible") void db.rpc("touch_presence");
    };
    updatePresence();
    const timer = window.setInterval(updatePresence, 60_000);
    return () => window.clearInterval(timer);
  }, [section, data.uid, db]);
  useEffect(() => {
    if (section !== "/shared") return;
    const refreshSharedPage = () => {
      if (document.visibilityState !== "visible") return;
      void qc.invalidateQueries({ queryKey: ["day"] });
      void loadSocialData();
    };
    const timer = window.setInterval(refreshSharedPage, 20_000);
    window.addEventListener("focus", refreshSharedPage);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshSharedPage);
    };
  }, [section, data.uid, qc, loadSocialData]);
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
  const createdDateInAlmaty = (value: string) => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Almaty",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  };
  // Show items created for this date, plus older items with a saved event on it.
  const selectedHabits = data.habits.filter(
    (habit) =>
      createdDateInAlmaty(habit.created_at) === selectedDay ||
      selectedLogs.some((log) => log.habit_id === habit.id),
  );
  const dayGoals = data.goals.filter(
    (goal) =>
      goal.goal_date === selectedDay ||
      (goal.goal_date < selectedDay &&
        data.goalProgress.some((entry) => entry.goal_id === goal.id && entry.log_date === selectedDay)),
  );
  const goalProgressAt = (goalId: string, date: string) =>
    data.goalProgress.find((x) => x.goal_id === goalId && x.log_date === date);
  const latestGoalCompletion = (goalId: string) =>
    data.goalProgress
      .filter((entry) => entry.goal_id === goalId && entry.progress === 100)
      .sort((a, b) => b.log_date.localeCompare(a.log_date))[0];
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
  const todayGoals = data.goals.filter((g) => g.goal_date <= today);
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
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : `${String((error as { code?: unknown })?.code ?? "")} ${String((error as { message?: unknown })?.message ?? error ?? "")}`;
      if (message.includes("complete_shared_task") || message.includes("PGRST202")) {
        toast.error("Supabase-та тапсырманы сақтау функциясы орнатылмаған. SQL миграциясын іске қосу керек.");
      } else if (message.includes("save_goal_progress")) {
        toast.error("Мақсат прогресін сақтау үшін Supabase миграциясын іске қосу керек.");
      } else {
        toast.error("Сақтау мүмкін болмады. Қайта көріңіз.");
      }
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
      ok = await mutate(() =>
        supabase.from("goals").insert({ user_id: data.uid, title: name, goal_date: today }),
      );
    if (section === "/shared") {
      const acceptedFriends = acceptedFriendships
        .map((friend) => friend.requester_id === data.uid ? friend.addressee_id : friend.requester_id);
      const recipients = f.getAll("recipients").map(String).filter((id) => acceptedFriends.includes(id));
      const taskFields = {
        title: name,
        description: String(f.get("description") ?? "").trim(),
        due_date: String(f.get("due_date") ?? "") || null,
      };
      if (f.get("is_shared") !== "on") {
        ok = await mutate(() => db.from("shared_tasks").insert({
          ...taskFields,
          user_id: data.uid,
          is_shared: false,
        }));
      } else {
        if (recipients.length === 0) {
          toast.error("Ортақ тапсырма үшін кемінде бір дос таңда.");
          return;
        }
        ok = await mutate(() => db.rpc("create_shared_task_with_invites", {
          _title: taskFields.title,
          _description: taskFields.description,
          _due_date: taskFields.due_date,
          _recipients: recipients,
        }));
      }
    }
    if (ok) {
      setModal(false);
      setSelectedTaskFriends([]);
      if (section === "/shared") void loadSocialData();
    }
  }
  async function saveGoalProgress(id: string, progress: number, date = today) {
    return mutate(() =>
      supabase.rpc("save_goal_progress", {
        _goal: id,
        _progress: progress,
        _date: date,
        _update_current_goal: date === today,
      }),
    );
  }
  async function toggleHabit(id: string) {
    const log = todayLogs.find((x) => x.habit_id === id);
    await mutate(() =>
      log
        ? supabase.from("habit_logs").delete().eq("id", log.id)
        : supabase.from("habit_logs").insert({ user_id: data.uid, habit_id: id, log_date: today }),
    );
  }
  async function toggleHabitOnDate(id: string, date: string) {
    const log = data.logs.find((entry) => entry.habit_id === id && entry.log_date === date);
    await mutate(() =>
      log
        ? supabase.from("habit_logs").delete().eq("id", log.id)
        : supabase.from("habit_logs").insert({ user_id: data.uid, habit_id: id, log_date: date }),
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
        {data.habits.map((h) => {
          const log = todayLogs.find((entry) => entry.habit_id === h.id);
          return (
            <div className="habit-row" key={h.id}>
              <Button
                variant="outline"
                size="icon"
                disabled={busy}
                aria-label={`${h.title} ${log ? "белгісін алып тастау" : "орындау"}`}
                className={log ? "check-done" : ""}
                onClick={() => toggleHabit(h.id)}
              >
                {log && <Check />}
              </Button>
              <span className="habit-record-label">
                {h.title}
                {log && (
                  <small className="record-audit">
                    Орындады: {auditName(log.completed_by ?? log.user_id)} · {auditTime(log.completed_at)}
                  </small>
                )}
              </span>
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
          );
        })}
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
            <small className="record-audit">
              Жазған: {auditName(d.user_id)} · {auditTime(d.created_at)}
            </small>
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
                  <Button onClick={() => { setSocialTab("friends"); document.getElementById("friend-search")?.focus(); }}>
                    <Plus />
                    Дос қосу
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
                    {todayGoals.map((g) => {
                      const completion = latestGoalCompletion(g.id);
                      const completed = g.progress === 100 || Boolean(completion);
                      return (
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
                        <label className="goal-complete-toggle">
                          <input
                            type="checkbox"
                            checked={completed}
                            disabled={busy}
                            onChange={(e) => void saveGoalProgress(g.id, e.target.checked ? 100 : 0)}
                          />
                          <span className="goal-checkbox"><Check/></span>
                          <span>{completed ? "Мақсат орындалды" : "Орындалды деп белгілеу"}</span>
                          <strong>{completed ? 100 : 0}%</strong>
                        </label>
                        {completed && (
                          <small className="record-audit form-success">
                            Орындады: {auditName(completion?.completed_by ?? completion?.user_id ?? data.uid)} · {auditTime(completion?.completed_at)}
                          </small>
                        )}
                      </article>
                      );
                    })}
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
                            <small className="record-audit">
                              Жазған: {auditName(m.user_id)} · {auditTime(m.created_at)}
                              {m.updated_at !== m.created_at && ` · Өзгерткен: ${auditTime(m.updated_at)}`}
                            </small>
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
                    <div className="social-panel-heading"><h2><Users/> Достар <span>({acceptedFriendships.length})</span></h2></div>
                    <form className="friends-search" onSubmit={async (e) => {
                      e.preventDefault();
                      if (!friendQuery.trim()) { toast.message("Іздеу үшін никнейм енгіз."); return; }
                      setSearchingFriends(true);
                      try {
                        const result = await db.rpc("search_friends", { _query: friendQuery });
                        if (result.error) { toast.error("Дос іздеу орындалмады. Соңғы Supabase миграциясын іске қос."); return; }
                        setFriendResults(result.data ?? []);
                        if (!result.data?.length) toast.message("Бұл атпен қолданушы табылмады.");
                      } finally {
                        setSearchingFriends(false);
                      }
                    }}>
                      <Search />
                      <input id="friend-search" value={friendQuery} onChange={e => setFriendQuery(e.target.value)} placeholder="Досыңның никнеймін іздеу..." />
                      <Button type="submit" disabled={searchingFriends}>{searchingFriends ? "Ізделуде..." : "Іздеу"}</Button>
                    </form>
                    {friendResults.length > 0 && <div className="friend-search-results">{friendResults.map(person => {
                      const relation = friendships.find(f=>(f.requester_id===person.id&&f.addressee_id===data.uid)||(f.addressee_id===person.id&&f.requester_id===data.uid));
                      return <div className="social-row friend-search-result" key={person.id}>{person.avatar_url ? <img className="friend-avatar" src={person.avatar_url} alt=""/> : <span className="friend-avatar">{person.display_name.slice(0,1).toUpperCase()}</span>}<strong>{person.display_name}</strong>{relation?.status==="accepted" ? <small>Достар</small> : relation?.status==="pending" ? <small>{relation.requester_id===data.uid?"Жауап күтілуде":"Кіріс сұраныс"}</small> : <Button onClick={async()=>{const r=await db.rpc("send_friend_request",{_recipient:person.id});if(r.error)toast.error("Достық сұранысы жіберілмеді");else {toast.success("Достық сұранысы «Сұраныстар» бөліміне жіберілді");setFriendResults([]);setSocialTab("requests");void loadSocialData();}}}><Plus/> Достық сұранысын жіберу</Button>}</div>;
                    })}</div>}
                    <nav className="social-tabs" aria-label="Достар бөлімдері">
                      <button type="button" className={socialTab === "friends" ? "active" : ""} onClick={() => setSocialTab("friends")}><Users/> Достар <span>{acceptedFriendships.length}</span></button>
                      <button type="button" className="social-tab-add" onClick={() => { setSelectedTaskFriends([]); setSharedTask(true); setModal(true); }}><Plus/> Тапсырма қосу</button>
                      <button type="button" className={socialTab === "requests" ? "active" : ""} onClick={() => setSocialTab("requests")}><Heart/> Сұраныстар <span>{friendships.filter(f=>f.addressee_id===data.uid&&f.status==="pending").length}</span></button>
                      <button type="button" className={socialTab === "invites" ? "active" : ""} onClick={() => setSocialTab("invites")}><ArrowRight/> Тапсырма шақырулары <span>{taskInvites.filter(i=>i.recipient_id===data.uid&&i.status==="pending").length}</span></button>
                    </nav>
                    {socialTab === "friends" && <div className="friend-cards">
                    {acceptedFriendships.map(f=>{
                      const friendId=f.requester_id===data.uid?f.addressee_id:f.requester_id;
                      const seen=friendLastSeen[friendId];
                      const online=!!seen&&Date.now()-new Date(seen).getTime()<5*60_000;
                      return <article className="friend-card" key={f.id}>
                        <div className="friend-card-heading">{friendAvatars[friendId] ? <img className="friend-avatar" src={friendAvatars[friendId]} alt="" /> : <span className="friend-avatar">{(friendNames[friendId] ?? "?").slice(0,1).toUpperCase()}</span>}<span className={`presence-dot ${online?"online":""}`} /><span className="friend-name-wrap"><strong>{friendNames[friendId] ?? "Аты көрсетілмеген"}</strong><small>{online?"Белсенді қазір":seen?`Соңғы рет ${new Date(seen).toLocaleString("kk-KZ")}`:"Белсенділігі белгісіз"}</small></span></div>
                        <div className="friend-card-actions"><Button variant="secondary" onClick={()=>{setSelectedTaskFriends([friendId]);setSharedTask(true);setModal(true);}}><Users/> Бірге тапсырма</Button><Button variant="outline" className="remove-friend-button" onClick={async()=>{if(!window.confirm(`${friendNames[friendId] ?? "Осы дос"} достар тізімінен өшірілсін бе?`))return;const result=await db.rpc("remove_friend",{_friend:friendId});if(result.error)toast.error("Досты өшіру мүмкін болмады");else{toast.success("Дос тізімнен өшірілді");void loadSocialData();}}}><Trash2/> Досты өшіру</Button></div>
                      </article>;
                    })}
                    {!friendships.some(f=>f.status==="accepted")&&<p className="social-empty">Досыңды іздеп, бірге дамуды баста ♡</p>}
                    </div>}
                    {socialTab === "requests" && <div className="social-request-list">
                      <h3>Кіріс сұраныстар</h3>
                      {friendships.filter(f=>f.addressee_id===data.uid&&f.status==="pending").map(f=><div className="social-row" key={f.id}><span>{friendNames[f.requester_id] ?? "Аты көрсетілмеген"}</span><Button onClick={async()=>{const result=await db.rpc("respond_friend_request",{_id:f.id,_accept:true});if(result.error)toast.error("Сұранысты қабылдау мүмкін болмады");else{toast.success("Дос қосылды");void loadSocialData();}}}>Қабылдау</Button><Button variant="outline" onClick={async()=>{const result=await db.rpc("respond_friend_request",{_id:f.id,_accept:false});if(result.error)toast.error("Сұранысты қабылдамау мүмкін болмады");else void loadSocialData();}}>Бас тарту</Button></div>)}
                      {!friendships.some(f=>f.addressee_id===data.uid&&f.status==="pending")&&<p className="social-empty">Кіріс сұраныс жоқ.</p>}
                      <h3>Жіберілген сұраныстар</h3>
                      {friendships.filter(f=>f.requester_id===data.uid&&f.status==="pending").map(f=><div className="social-row" key={f.id}><span>{friendNames[f.addressee_id] ?? "Аты көрсетілмеген"}</span><small>Жауап күтілуде</small></div>)}
                      {!friendships.some(f=>f.requester_id===data.uid&&f.status==="pending")&&<p className="social-empty">Жіберілген сұраныс жоқ.</p>}
                    </div>}
                    {socialTab === "invites" && <div className="social-request-list">
                      {taskInvites.filter(i=>i.recipient_id===data.uid&&i.status==="pending").map(i=><div className="social-row" key={i.id}><span><strong>{friendNames[i.sender_id] ?? "Аты көрсетілмеген"}</strong> шақырды: {i.title}</span><Button onClick={async()=>{const r=await db.rpc("respond_task_invite",{_id:i.id,_accept:true});if(r.error)toast.error("Шақыру қабылданбады");else{toast.success("Тапсырма қосылды");void loadSocialData();void refresh();}}}>Қабылдау</Button><Button variant="outline" onClick={async()=>{const r=await db.rpc("respond_task_invite",{_id:i.id,_accept:false});if(r.error)toast.error("Шақыруды қабылдамау мүмкін болмады");else void loadSocialData();}}>Бас тарту</Button></div>)}
                      {taskInvites.filter(i=>i.sender_id===data.uid&&i.status==="pending").map(i=><div className="social-row" key={i.id}><span><strong>{friendNames[i.recipient_id] ?? "Аты көрсетілмеген"}</strong> · «{i.title}» тапсырмасы</span><small>Жауап күтілуде</small></div>)}
                      {!taskInvites.some(i=>i.recipient_id===data.uid&&i.status==="pending")&&!taskInvites.some(i=>i.sender_id===data.uid&&i.status==="pending")&&<p className="social-empty">Әзірге тапсырма шақыруы жоқ.</p>}
                    </div>}
                  </section>
                  <aside className="activity-feed">
                    <h2><Heart/> Достардың белсенділігі</h2>
                    {friendActivity.slice(0,12).map(entry=><div className="activity-feed-row" key={entry.id}>{friendAvatars[entry.userId]?<img className="friend-avatar" src={friendAvatars[entry.userId]} alt=""/>:<span className="friend-avatar">{(friendNames[entry.userId]??"?").slice(0,1)}</span>}<span><strong>{friendNames[entry.userId]}</strong><small>«{entry.task.title}» тапсырмасын {entry.action}</small></span><time>{new Date(entry.at).toLocaleString("kk-KZ")}</time></div>)}
                    {!friendActivity.length&&<p className="social-empty">Достарың тапсырма қосқанда не орындағанда, әрекеттері осында көрінеді.</p>}
                  </aside>
                  </div>
                  <section className="shared-tasks-section">
                    <div className="shared-tasks-heading"><div><h2><Check/> Тапсырмалар</h2><p>Достарыңмен бірге тапсырма қосып, орында.</p></div><nav className="task-filter-tabs" aria-label="Тапсырмаларды сүзу">{([["all","Барлығы"],["mine","Менің тапсырмаларым"],["friends","Достардың тапсырмалары"]] as const).map(([value,label])=><button type="button" className={taskView===value?"active":""} key={value} onClick={()=>setTaskView(value)}>{label}</button>)}</nav></div>
                  {data.tasks.length ? (
                    <div className="diary-grid">
                      {data.tasks.filter(t=>taskView==="all"||(taskView==="mine"?t.user_id===data.uid:t.user_id!==data.uid)).map((t) => {
                        const mine = t.user_id === data.uid;
                        const member = data.members.find(
                          (m) => m.task_id === t.id && m.user_id === data.uid,
                        );
                        const members = data.members.filter((m) => m.task_id === t.id);
                        return (
                          <article className="entry-card" key={t.id}>
                            <div className="entry-date"><Users/><span>{t.is_shared === false ? "Жеке тапсырма" : "Ортақ тапсырма"}</span></div>
                            <h3>{t.title}</h3>
                            <small className="task-meta">Қосқан: {friendNames[t.user_id] ?? (mine ? data.profile.display_name : "Аты көрсетілмеген")}</small>
                            {t.description && <p className="shared-task-description">{t.description}</p>}
                            {t.due_date && <small className="shared-task-due">Мерзімі: {new Date(t.due_date + "T12:00:00").toLocaleDateString("kk-KZ")}</small>}
                            {t.is_shared !== false && <div className="task-recipients"><strong>Қатысушылар:</strong> {[...new Set([...members.map(m=>m.user_id),...taskInvites.filter(i=>i.task_id===t.id&&i.status==="pending").map(i=>i.recipient_id)])].map(id=>friendNames[id]??(id===data.uid?data.profile.display_name:"Аты көрсетілмеген")).join(", ")||"Шақыру күтілуде"}</div>}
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
                            {t.completed && <small className="shared-task-completion">Орындады: {(t.completed_by ? friendNames[t.completed_by] : null) ?? (mine ? data.profile.display_name : "Аты көрсетілмеген")} · {t.completed_at ? new Date(t.completed_at).toLocaleString("kk-KZ") : "уақыты белгісіз"}</small>}
                            {members.filter((participant) => participant.completed).map((participant) => <small className="shared-task-completion" key={participant.id}>Орындады: {friendNames[participant.completed_by ?? participant.user_id] ?? (participant.user_id === data.uid ? data.profile.display_name : "Аты көрсетілмеген")} · {participant.completed_at ? new Date(participant.completed_at).toLocaleString("kk-KZ") : "уақыты белгісіз"}</small>)}
                            {mine && (
                              <div className="task-actions">
                                <Button variant="ghost" onClick={()=>{setInviteTaskId(t.id);setSelectedInviteFriends([]);}}><Users/> Дос шақыру</Button>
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
                    <Empty text="Досыңмен бірге орындайтын тапсырма қос." />
                  )}
                  </section>
                  <section className="task-history">
                    <h2>Орындалу тарихы</h2>
                    {taskCompletionHistory.length ? taskCompletionHistory.map((entry) => (
                      <div className="task-history-row" key={entry.task.id + entry.userId + entry.completedAt}>
                        <Check/>
                        <span><strong>{friendNames[entry.userId] ?? (entry.userId === data.uid ? data.profile.display_name : "Аты көрсетілмеген")}</strong><small>{entry.task.title}</small></span>
                        <time>{new Date(entry.completedAt).toLocaleString("kk-KZ")}</time>
                      </div>
                    )) : <p className="social-empty">Орындалған тапсырмалар осында көрсетіледі.</p>}
                  </section>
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
                              const log = selectedLogs.find((entry) => entry.habit_id === h.id);
                              return (
                                <label className="history-check-row" key={h.id}>
                                  <input type="checkbox" checked={done} disabled={busy} onChange={() => void toggleHabitOnDate(h.id, selectedDay)} />
                                  <span className="goal-checkbox"><Check/></span>
                                  <span className="history-record-label">
                                    {h.title}
                                    {done && <small className="record-audit">Орындады: {auditName(log?.completed_by ?? log?.user_id)} · {auditTime(log?.completed_at)}</small>}
                                  </span>
                                  <strong className={done ? "form-success" : ""}>{done ? "Орындалды" : "Орындалмады"}</strong>
                                </label>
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
                              const completed = snapshot?.progress === 100;
                              return (
                                <label className="history-check-row" key={g.id}>
                                  <input type="checkbox" checked={completed} disabled={busy} onChange={(event) => void saveGoalProgress(g.id, event.target.checked ? 100 : 0, selectedDay)} />
                                  <span className="goal-checkbox"><Check/></span>
                                  <span className="history-record-label">
                                    {g.title}
                                    {completed && (
                                      <small className="record-audit">Орындады: {auditName(snapshot.completed_by ?? snapshot.user_id)} · {auditTime(snapshot.completed_at)}</small>
                                    )}
                                  </span>
                                  <strong className={completed ? "form-success" : ""}>{completed ? "100%" : "0%"}</strong>
                                </label>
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
        <DialogContent className={section === "/shared" ? "task-dialog" : undefined}>
          <DialogHeader>
            <DialogTitle>
              {section === "/habits"
                ? "Жаңа әдет"
                : section === "/goals"
                  ? "Жаңа мақсат"
                : section === "/shared"
                    ? sharedTask ? "Доспен тапсырма қосу" : "Жеке тапсырма қосу"
                    : "Жаңа күнделік жазбасы"}
            </DialogTitle>
            <DialogDescription>{section === "/shared" ? sharedTask ? "Тапсырманың атауын, кімдермен орындайтыныңды және мерзімін көрсет." : "Өзіңе арналған жеке тапсырма жаса." : "Өзің үшін тағы бір қадам."}</DialogDescription>
          </DialogHeader>
          <form onSubmit={create} className="auth-form">
            <label>
              {section === "/shared" ? "Тапсырма атауы" : "Атауы"}
              <input name="title" placeholder={section === "/shared" ? "Мысалы: 20 минут кітап оқу" : "Ойыңды осында жаз..."} required maxLength={200} />
            </label>
            {section === "/shared" && <>
              <label>
                Сипаттамасы
                <textarea name="description" placeholder="Мысалы: бүгін қай тарауды оқитыныңды жазың..." maxLength={3000} />
              </label>
              <div className="task-type-picker" role="group" aria-label="Тапсырма түрі">
                <button type="button" className={sharedTask ? "active" : ""} onClick={() => setSharedTask(true)}><Users/><span><strong>Достармен ортақ</strong><small>Таңдалған достарға тапсырма жіберіледі</small></span></button>
                <button type="button" className={!sharedTask ? "active" : ""} onClick={() => setSharedTask(false)}><Heart/><span><strong>Жеке тапсырма</strong><small>Тапсырма тек өзіңе көрінеді</small></span></button>
                <input type="hidden" name="is_shared" value={sharedTask ? "on" : ""} />
              </div>
              {sharedTask && <div className="task-recipient-picker">
                <div className="task-recipient-heading"><strong>Кімдермен орындайсың?</strong><span>Бір немесе бірнеше дос таңда · {selectedTaskFriends.length} таңдалды</span></div>
                <div className="task-recipient-list">{acceptedFriendships.map(friend=>{
                  const friendId=friend.requester_id===data.uid?friend.addressee_id:friend.requester_id;
                  return <label key={friend.id}><input type="checkbox" name="recipients" value={friendId} checked={selectedTaskFriends.includes(friendId)} onChange={event=>setSelectedTaskFriends(current=>event.target.checked?[...current,friendId]:current.filter(id=>id!==friendId))}/>{friendAvatars[friendId]?<img className="friend-avatar" src={friendAvatars[friendId]} alt=""/>:<span className="friend-avatar">{(friendNames[friendId]??"?").slice(0,1)}</span>}<span>{friendNames[friendId] ?? "Аты көрсетілмеген"}</span></label>;
                })}{!acceptedFriendships.length&&<p>Алдымен никнейм арқылы дос қос.</p>}</div>
              </div>}
              <label>
                Орындау мерзімі
                <input type="date" name="due_date" min={today} />
              </label>
            </>}
            {(section === "/diary" || section === "/dashboard") && (
              <label>
                Ойларым
                <textarea name="content" placeholder="Бүгін мен..." required maxLength={20000} />
              </label>
            )}
            <Button disabled={busy}>
              {busy ? "Сақталуда..." : section === "/shared" ? "Қосу" : "Сақтау"}
              <Check />
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!inviteTaskId} onOpenChange={(open)=>{if(!open){setInviteTaskId(null);setSelectedInviteFriends([]);}}}>
        <DialogContent className="task-dialog">
          <DialogHeader>
            <DialogTitle>Бар тапсырмаға дос шақыру</DialogTitle>
            <DialogDescription>Шақыру досыңа «Тапсырма шақырулары» бөліміне келеді. Қабылдаған соң тапсырма ортақ болады.</DialogDescription>
          </DialogHeader>
          {inviteTaskId && <>
            <p className="invite-task-title">{data.tasks.find(task=>task.id===inviteTaskId)?.title}</p>
            <div className="task-recipient-picker">
              <div className="task-recipient-heading"><strong>Кімді шақырасың?</strong><span>Бір немесе бірнеше дос таңда · {selectedInviteFriends.length} таңдалды</span></div>
              <div className="task-recipient-list">
                {acceptedFriendships.map(friend=>{
                  const friendId=friend.requester_id===data.uid?friend.addressee_id:friend.requester_id;
                  const alreadyMember=data.members.some(member=>member.task_id===inviteTaskId&&member.user_id===friendId);
                  const pendingInvite=taskInvites.some(invite=>invite.task_id===inviteTaskId&&invite.recipient_id===friendId&&invite.status==="pending");
                  const unavailable=alreadyMember||pendingInvite;
                  return <label key={friend.id} className={unavailable?"task-recipient-disabled":""}><input type="checkbox" checked={selectedInviteFriends.includes(friendId)} disabled={unavailable} onChange={event=>setSelectedInviteFriends(current=>event.target.checked?[...current,friendId]:current.filter(id=>id!==friendId))}/>{friendAvatars[friendId]?<img className="friend-avatar" src={friendAvatars[friendId]} alt=""/>:<span className="friend-avatar">{(friendNames[friendId]??"?").slice(0,1)}</span>}<span>{friendNames[friendId]??"Аты көрсетілмеген"}</span><small>{alreadyMember?"Қатысушы":pendingInvite?"Шақыру жіберілді":""}</small></label>;
                })}
                {!acceptedFriendships.length&&<p>Алдымен никнейнмен дос қосып, сұраныстың қабылданғанын күт.</p>}
              </div>
            </div>
            <Button disabled={busy||selectedInviteFriends.length===0} onClick={async()=>{
              if(!inviteTaskId)return;
              setBusy(true);
              try{
                const result=await db.rpc("invite_friends_to_task",{_task:inviteTaskId,_friends:selectedInviteFriends});
                if(result.error)throw result.error;
                toast.success("Тапсырма шақыруы жіберілді");
                setInviteTaskId(null);
                setSelectedInviteFriends([]);
                setSocialTab("invites");
                await loadSocialData();
                await refresh();
              }catch{toast.error("Досқа тапсырма шақыру мүмкін болмады");}
              finally{setBusy(false);}
            }}>{busy?"Жіберілуде...":"Тапсырма шақыруын жіберу"}<ArrowRight/></Button>
          </>}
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

