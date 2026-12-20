// The engagement cards at the top of the employee's home page: Today's tasks and My streak. When the owner has switched
// Today's tasks off for the company, the older "Today's 5 minutes" card is shown instead, exactly as before.

import { useEffect, useState } from 'react';
import DailyReadingCard from './DailyReadingCard';
import StreakCard from './StreakCard';
import TodayTasksCard from './TodayTasksCard';
import { useMyEngagement } from '../../services/engagement/useMyEngagement';
import { loadLearningSettings } from '../../services/learningSettings/learningSettingsService';
import type { LearningSettings } from '../../services/learningSettings/learningSettingsService';
import type { DailyCourse } from '../../services/dailyReading/dailyReadingService';

export default function EngagementSection({ courses }: { courses: DailyCourse[] }) {
  const [settings, setSettings] = useState<LearningSettings | null>(null);
  useEffect(() => { void loadLearningSettings().then(setSettings); }, []);
  const needData = !!settings && (settings.streak || settings.tasks);
  const { data, refresh } = useMyEngagement(needData);

  if (!settings) return null; // the switches arrive almost at once; showing nothing avoids a card that flips
  return (
    <>
      {settings.tasks ? <TodayTasksCard courses={courses} engagement={data} onChanged={refresh} /> : <DailyReadingCard courses={courses} />}
      {settings.streak && data && <StreakCard data={data} />}
    </>
  );
}
