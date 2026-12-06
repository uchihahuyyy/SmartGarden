/**
 * theme.js - Hệ thống Design Token (bảng màu, khoảng cách, bo góc, đổ bóng và khung tối đa)
 * dùng thống nhất trên toàn bộ màn hình và component của ứng dụng Smart Garden.
 */
import { Platform } from 'react-native';

export const COLORS = {
  // Brand & Forest Canopy
  canopy: '#0B2B20',
  canopyElevated: '#133D2E',
  canopyBorder: '#215743',
  mint: '#5EEAD4',
  mintBright: '#6EE7B7',
  mintSoft: '#CCFBF1',

  primary: '#157347',
  primaryDark: '#0E5132',
  primaryLight: '#E7F6EE',
  primaryBorder: '#B7E4CE',

  // Crisp Botanical Surfaces
  background: '#F2F5F3',
  surface: '#FFFFFF',
  surfaceSoft: '#F8FAF9',
  surfaceMuted: '#EBF0ED',
  border: '#E1E8E4',
  borderStrong: '#CFDAD4',

  // Typography
  textPrimary: '#0F241B',
  textSecondary: '#4B6056',
  textMuted: '#7B8F85',
  textOnDark: '#F8FBF9',
  textOnDarkMuted: '#9FB9AE',

  // Semantic Accents
  success: '#15803D',
  successBg: '#DCFCE7',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  info: '#0369A1',
  infoBg: '#E0F2FE',

  // Sensor Palette
  temp: '#EA580C',
  humidity: '#0284C7',
  soil: '#15803D',
  water: '#2563EB',
  light: '#D97706',

  // Terminal Log Dark Card
  terminalBg: '#0C1A15',
  terminalSurface: '#132620',
  terminalBorder: '#1E382F',
};

export const SPACING = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
};

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
};

export const SHADOWS = {
  card: Platform.select({
    web: {
      boxShadow: '0 4px 16px rgba(11, 43, 32, 0.06)',
    },
    default: {
      shadowColor: '#0B2B20',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.07,
      shadowRadius: 12,
      elevation: 3,
    },
  }),
  hero: Platform.select({
    web: {
      boxShadow: '0 12px 28px rgba(11, 43, 32, 0.22)',
    },
    default: {
      shadowColor: '#0B2B20',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.22,
      shadowRadius: 18,
      elevation: 8,
    },
  }),
  floatingBar: Platform.select({
    web: {
      boxShadow: '0 12px 28px rgba(11, 43, 32, 0.28)',
    },
    default: {
      shadowColor: '#0B2B20',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.26,
      shadowRadius: 18,
      elevation: 12,
    },
  }),
};

export const LAYOUT = {
  maxWidth: 460,
};
