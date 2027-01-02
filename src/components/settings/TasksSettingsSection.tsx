import React from 'react';
import { AppSettings, ThemeDefinition } from '../../types';
import { TagsAndVisibilitySettingsPanel } from './TagsAndVisibilitySettingsPanel';
import { TodoHelperBarEditor } from './HelperBarEditors';

interface TasksSettingsSectionProps {
  settings: AppSettings;
  theme: ThemeDefinition;
  onUpdateSettings: (newSettings: AppSettings) => void;
}

export const TasksSettingsSection: React.FC<TasksSettingsSectionProps> = ({
  settings,
  theme,
  onUpdateSettings,
}) => {
  return (
    <div className="space-y-4">
      <TagsAndVisibilitySettingsPanel
        noBorderTop
        settings={settings}
        theme={theme}
        onUpdateSettings={onUpdateSettings}
      />

      <TodoHelperBarEditor settings={settings} theme={theme} onUpdateSettings={onUpdateSettings} />
    </div>
  );
};
