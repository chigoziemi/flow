import type { HelpArticle } from "@/lib/help";
import { article as accountSettings } from "./account-settings";
import { article as auditLog } from "./audit-log";
import { article as automations } from "./automations";
import { article as boardViews } from "./board-views";
import { article as boardsAndTemplates } from "./boards-and-templates";
import { article as columns } from "./columns";
import { article as connectAndMirror } from "./connect-and-mirror";
import { article as dashboards } from "./dashboards";
import { article as dependencies } from "./dependencies";
import { article as docs } from "./docs";
import { article as flowBasics } from "./flow-basics";
import { article as forms } from "./forms";
import { article as formulas } from "./formulas";
import { article as importAndExport } from "./import-and-export";
import { article as installAndShortcuts } from "./install-and-shortcuts";
import { article as integrations } from "./integrations";
import { article as inviteAndRoles } from "./invite-and-roles";
import { article as itemsAndSubitems } from "./items-and-subitems";
import { article as myWorkAndSearch } from "./my-work-and-search";
import { article as notifications } from "./notifications";
import { article as plansAndBilling } from "./plans-and-billing";
import { article as privateBoardsAndGuests } from "./private-boards-and-guests";
import { article as remindersAndRepeating } from "./reminders-and-repeating";
import { article as timeTracking } from "./time-tracking";
import { article as timelineAndBaselines } from "./timeline-and-baselines";
import { article as trashAndArchive } from "./trash-and-archive";
import { article as updatesAndFiles } from "./updates-and-files";
import { article as workload } from "./workload";

/** Every Help centre article, in reading order within each category. */
export const ARTICLES: HelpArticle[] = [
  flowBasics,
  boardsAndTemplates,
  columns,
  itemsAndSubitems,
  updatesAndFiles,
  docs,
  myWorkAndSearch,
  dependencies,
  remindersAndRepeating,
  boardViews,
  timelineAndBaselines,
  workload,
  forms,
  dashboards,
  automations,
  formulas,
  connectAndMirror,
  timeTracking,
  importAndExport,
  integrations,
  inviteAndRoles,
  privateBoardsAndGuests,
  trashAndArchive,
  notifications,
  accountSettings,
  plansAndBilling,
  auditLog,
  installAndShortcuts,
];

export function getArticle(slug: string): HelpArticle | undefined {
  return ARTICLES.find((a) => a.slug === slug);
}
