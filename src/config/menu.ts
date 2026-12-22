import { ROUTES } from "../constants/routes";

export interface MenuItem {
  id: string;
  title: string;
  route: string;
  icon: string;
  visible: boolean;
  group: string;
  // Opens in a new browser tab via a plain <a target="_blank"> instead of
  // client-side navigation — for Live Quiz, which is a logically separate
  // app section (own auth, own layout) living in the same SPA bundle.
  external?: boolean;
}

export const MENU: MenuItem[] = [
  // Live Quiz sits first — Admin-tier only, and only once the company has
  // purchased the add-on (see Sidebar.tsx: liveQuizEnabled + VIEW_COMPANY).
  {
    id: "live-quiz",
    title: "Live Quiz",
    route: ROUTES.QUIZ_ADMIN_DASHBOARD,
    icon: "gamepad-2",
    visible: true,
    group: "Overview",
    external: true,
  },
  // Calling App via an existing LMS login — opens WITHIN the normal app
  // shell (not external), since this entry point uses the person's own
  // employee session directly. Only shown once Sidebar.tsx confirms they
  // actually have a calling_app_admins grant (see hasCallingAppGrant) —
  // company module flag alone isn't enough, unlike every other item here.
  {
    id: "calling-app",
    title: "Calling App",
    route: ROUTES.CALLING_APP,
    icon: "phone-call",
    visible: true,
    group: "Overview",
  },
  // Lead CRM (premium add-on) - shown only to people the database gives access (see Sidebar.tsx: hasCrm).
  {
    id: "crm",
    title: "Lead CRM",
    route: ROUTES.CRM,
    icon: "users",
    visible: true,
    group: "Overview",
  },
  // Performance Tracker via the existing LMS login — same shape as
  // Calling App above (uses this employee's own session, not a separate
  // credential), gated by the performance_tracker company module.
  {
    id: "performance-tracker",
    title: "Performance Tracker",
    route: ROUTES.PERFORMANCE_TRACKER,
    icon: "trending-up",
    visible: true,
    group: "Overview",
  },
  {
    id: "scripts",
    title: "Scripts",
    route: ROUTES.SCRIPTS,
    icon: "file-text",
    visible: true,
    group: "Overview",
  },
  // Shown only once an admin has switched AI Practice on for the company (see Sidebar.tsx: practiceEnabled).
  {
    id: "ai-practice",
    title: "AI Practice",
    route: ROUTES.PRACTICE,
    icon: "mic",
    visible: true,
    group: "Overview",
  },
  {
    id: "dashboard",
    title: "Dashboard",
    route: ROUTES.DASHBOARD,
    icon: "layout-dashboard",
    visible: true,
    group: "Overview",
  },
  {
    id: "help-center",
    title: "Help Center",
    route: ROUTES.HELP_CENTER,
    icon: "help-circle",
    visible: true,
    group: "Overview",
  },

  // ── My Learning ──────────────────────────────────────────────────────
  {
    id: "learning-home",
    title: "My Dashboard",
    route: ROUTES.LEARNING_HOME,
    icon: "home",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-courses",
    title: "Course Catalog",
    route: ROUTES.MY_COURSES,
    icon: "book-open",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-assessments",
    title: "My Assessments",
    route: ROUTES.MY_ASSESSMENTS,
    icon: "clipboard-check",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-certificates",
    title: "My Certificates",
    route: ROUTES.MY_CERTIFICATES,
    icon: "award",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-learning-paths",
    title: "My Learning Path",
    route: ROUTES.MY_LEARNING_PATHS,
    icon: "map",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-progress",
    title: "My Progress",
    route: ROUTES.MY_PROGRESS,
    icon: "bar-chart-3",
    visible: true,
    group: "My Learning",
  },
  {
    id: "videos",
    title: "Videos",
    route: ROUTES.VIDEOS,
    icon: "video",
    visible: true,
    group: "My Learning",
  },
  {
    id: "projects",
    title: "Projects",
    route: ROUTES.PROJECTS,
    icon: "folder",
    visible: true,
    group: "My Learning",
  },
  {
    id: "induction",
    title: "Induction",
    route: ROUTES.INDUCTION,
    icon: "graduation-cap",
    visible: true,
    group: "My Learning",
  },
  {
    id: "my-attendance",
    title: "My Attendance",
    route: ROUTES.MY_ATTENDANCE,
    icon: "calendar-check",
    visible: true,
    group: "Overview",
  },
  {
    id: "recycle-bin",
    title: "Recycle Bin",
    route: ROUTES.RECYCLE_BIN,
    icon: "trash-2",
    visible: true,
    group: "Overview",
  },
  {
    id: "video-studio",
    title: "Video Studio",
    route: ROUTES.VIDEO_STUDIO,
    icon: "clapperboard",
    visible: true,
    group: "Overview",
  },
  {
    id: "my-tickets",
    title: "Support Tickets",
    route: ROUTES.MY_TICKETS,
    icon: "life-buoy",
    visible: true,
    group: "Overview",
  },

  // ── Teaching (Trainer only) ──────────────────────────────────────────
  {
    id: "trainer-courses",
    title: "My Courses",
    route: ROUTES.TRAINER_COURSES,
    icon: "book-open",
    visible: true,
    group: "Teaching",
  },
  {
    id: "trainer-batches",
    title: "My Batches",
    route: ROUTES.TRAINER_BATCHES,
    icon: "layers",
    visible: true,
    group: "Teaching",
  },
  {
    id: "trainer-students",
    title: "My Students",
    route: ROUTES.TRAINER_STUDENTS,
    icon: "users",
    visible: true,
    group: "Teaching",
  },
  {
    id: "trainer-results",
    title: "Student Results",
    route: ROUTES.TRAINER_RESULTS,
    icon: "bar-chart-3",
    visible: true,
    group: "Teaching",
  },
  {
    id: "trainer-grading-queue",
    title: "Grading Queue",
    route: ROUTES.TRAINER_GRADING_QUEUE,
    icon: "clipboard-check",
    visible: true,
    group: "Teaching",
  },

  // ── Manage ───────────────────────────────────────────────────────────
  {
    id: "employees",
    title: "Employees",
    route: ROUTES.EMPLOYEES,
    icon: "users",
    visible: true,
    group: "Manage",
  },
  {
    id: "training",
    title: "Training",
    route: ROUTES.TRAINING,
    icon: "graduation-cap",
    visible: true,
    group: "Manage",
  },
  {
    id: "courses",
    title: "Courses",
    route: ROUTES.COURSES,
    icon: "book-open",
    visible: true,
    group: "Manage",
  },
  {
    id: "modules",
    title: "Modules",
    route: ROUTES.MODULES,
    icon: "layers",
    visible: true,
    group: "Manage",
  },
  {
    id: "assessment",
    title: "Assessment",
    route: ROUTES.ASSESSMENT,
    icon: "clipboard-check",
    visible: true,
    group: "Manage",
  },
  {
    id: "reports",
    title: "Reports",
    route: ROUTES.REPORTS,
    icon: "bar-chart-3",
    visible: true,
    group: "Manage",
  },

  // ── System ───────────────────────────────────────────────────────────
  {
    id: "settings",
    title: "Settings",
    route: ROUTES.SETTINGS,
    icon: "settings",
    visible: true,
    group: "System",
  },
  {
    id: "admin",
    title: "Admin",
    route: ROUTES.ADMIN,
    icon: "shield",
    visible: true,
    group: "System",
  },
  {
    id: "market-analytics",
    title: "Market Analytics",
    route: ROUTES.MARKET_ANALYTICS,
    icon: "trending-up",
    visible: true,
    group: "System",
  },

  // ── Extras — just for fun, not part of the learning curriculum ────────
  {
    id: "brainstorming",
    title: "Brainstorming",
    route: ROUTES.BRAINSTORMING,
    icon: "lightbulb",
    visible: true,
    group: "Extras",
  },
];
