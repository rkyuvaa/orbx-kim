import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { getMuiTheme, getFontScaleMetrics, darkSurfaces, lightSurfaces, type FontScale } from '@/theme/muiTheme';

interface ThemeModeContextValue {
  mode: 'light' | 'dark';
  toggleThemeMode: () => void;
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
}

const ThemeModeContext = createContext<ThemeModeContextValue>({
  mode: 'light',
  toggleThemeMode: () => {},
  fontScale: 'normal',
  setFontScale: () => {},
});

export const useThemeMode = () => useContext(ThemeModeContext);

export function ThemeModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('erp_theme_mode');
    return saved === 'dark' || saved === 'light' ? saved : 'light';
  });

  const [fontScale, setFontScaleState] = useState<FontScale>(() => {
    const saved = localStorage.getItem('erp_font_scale');
    return saved === 'compact' || saved === 'normal' || saved === 'large' ? saved : 'normal';
  });

  const toggleThemeMode = () => {
    setMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('erp_theme_mode', next);
      return next;
    });
  };

  const setFontScale = (scale: FontScale) => {
    localStorage.setItem('erp_font_scale', scale);
    setFontScaleState(scale);
  };

  useEffect(() => {
    const surfaces = mode === 'dark' ? darkSurfaces : lightSurfaces;
    if (mode === 'dark') {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
    document.body.style.backgroundColor = surfaces.background;
    document.body.style.color = surfaces.textPrimary;
  }, [mode]);

  useEffect(() => {
    const metrics = getFontScaleMetrics(fontScale);
    document.documentElement.style.fontSize = `${metrics.htmlPx}px`;
    document.body.style.fontSize = `${metrics.bodyPx}px`;
  }, [fontScale]);

  const muiTheme = useMemo(() => getMuiTheme(mode, fontScale), [mode, fontScale]);

  return (
    <ThemeModeContext.Provider value={{ mode, toggleThemeMode, fontScale, setFontScale }}>
      <ThemeProvider theme={muiTheme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ThemeModeContext.Provider>
  );
}
