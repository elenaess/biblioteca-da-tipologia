// Psiu layout tokens with Biblioteca colors.
export const colors = {
 bg:'#F4EFE6', bgSoft:'#F7F3EC', panel:'#FFFCF6', panel2:'#EBE3D7', panel3:'#E4D8C9',
 elevated:'#F1DFD1', border:'#DED3C4', borderSoft:'#E8DED0',
 text:'#322B25', textSoft:'#514337', muted:'#726454', faint:'#796C5E',
 blue:'#924931', blue2:'#9C4D35', purple:'#7C4F43', cyan:'#45776C', green:'#577447',
 yellow:'#DBAF45',red:'#A73B32',white:'#FFFFFF',black:'#352718',
} as const;
export const accentWash="rgba(146,73,49,.11)";
export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
};

export const spacing = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  xxl: 32,
};

export const motion = {
  quick: 48,
  normal: 90,
  slow: 135,

  spring: {
    damping: 28,
    stiffness: 620,
    mass: 0.24,
  },
};
export const palette={background:colors.bg,surface:colors.panel,ink:colors.text,muted:colors.muted,accent:colors.blue,border:colors.border,selected:colors.elevated,placeholder:colors.panel2,white:colors.white} as const;
export const typography={
 family:"sans-serif",screenTitle:{fontSize:22,fontWeight:"700" as const,letterSpacing:-.5},
 title:{fontSize:25,fontWeight:"800" as const},section:{fontSize:14,fontWeight:"700" as const},
 body:{fontSize:14,lineHeight:20},meta:{fontSize:11,lineHeight:16}
};
