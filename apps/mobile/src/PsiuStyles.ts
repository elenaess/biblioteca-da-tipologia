// Original mobile screen styles from elenaess/eliseo.
import {StyleSheet} from "react-native";
import {colors,radii,spacing} from "./theme";
export const Drive=StyleSheet.create({

    header: {
      height: 64,

      flexDirection:
        'row',

      alignItems:
        'center',

      gap: 7,

      paddingHorizontal:
        spacing.lg,
    },

    title: {
      color:
        colors.text,

      fontSize: 22,

      fontWeight:
        '700',

      letterSpacing:
        -0.5,
    },

    searchBox: {
      height: 46,

      flexDirection:
        'row',

      alignItems:
        'center',

      gap: 9,

      paddingHorizontal: 13,

      backgroundColor:
        colors.panel2,

      borderRadius:
        radii.md,
    },

    searchInput: {
      flex: 1,

      color:
        colors.text,

      fontSize: 13,
    },

    tab: {
      flex: 1,

      flexDirection:
        'row',

      alignItems:
        'center',

      justifyContent:
        'center',

      gap: 6,

      borderRadius: 12,
    },

    tabActive: {
      backgroundColor:
        'rgba(146,73,49,0.11)',
    },

    tabText: {
      color:
        colors.muted,

      fontSize: 10,

      fontWeight:
        '600',
    },

    tabTextActive: {
      color:
        colors.blue,
    },

    sectionHeader: {
      height: 35,

      flexDirection:
        'row',

      alignItems:
        'center',
    },

    sectionTitle: {
      flex: 1,

      color:
        colors.textSoft,

      fontSize: 12,

      fontWeight:
        '700',
    },

    sectionCount: {
      color:
        colors.faint,

      fontSize: 9,

      fontWeight:
        '600',
    },

    fileCard: {
      flex: 1,

      flexDirection:
        'row',

      alignItems:
        'center',

      paddingHorizontal: 10,

      backgroundColor:
        colors.panel,

      borderRadius:
        radii.md,
    },

    fileIconBox: {
      width: 43,
      height: 43,

      alignItems:
        'center',

      justifyContent:
        'center',

      backgroundColor:
        colors.panel2,

      borderRadius: 12,
    },

    fileName: {
      color:
        colors.text,

      fontSize: 12,

      fontWeight:
        '700',
    },

    fileMeta: {
      marginTop: 4,

      color:
        colors.faint,

      fontSize: 9,
    },

    folderCard: {
      flex: 1,

      padding: 13,

      justifyContent:
        'space-between',

      backgroundColor:
        colors.panel,

      borderRadius:
        radii.lg,
    },
});
export const Feed=StyleSheet.create({

    top: {
      height: 64,

      flexDirection:
        'row',

      alignItems:
        'center',

      paddingHorizontal:
        spacing.lg,
    },

    topButtonInner: {
      flex: 1,

      alignItems:
        'center',

      justifyContent:
        'center',

      backgroundColor:
        colors.panel2,

      borderRadius:
        13,
    },

    tabs: {
      height: 44,

      flexShrink: 0,

      flexDirection:
        'row',

      alignItems:
        'center',

      gap: 20,

      paddingHorizontal:
        spacing.lg,

      marginBottom: 4,
    },

    tab: {
      color:
        colors.faint,

      fontSize: 12,

      fontWeight:
        '600',
    },

    activeTab: {
      color:
        colors.blue,
    },

    composer: {
      minHeight: 72,

      marginBottom: 8,

      padding: 11,

      backgroundColor:
        colors.panel2,

      borderRadius:
        radii.lg,
    },

    composerTop: {
      flexDirection:
        'row',

      alignItems:
        'center',

      gap: 10,
    },

    post: {
      padding: 15,

      backgroundColor:
        colors.panel,

      borderRadius:
        radii.lg,
    },

    name: {
      color:
        colors.text,

      fontSize: 14,

      fontWeight:
        '700',
    },
});
export const Profile=StyleSheet.create({

    profileCard: {
      overflow: 'hidden',
      minHeight: 250,

      marginTop: 8,

      padding: 22,

      alignItems:
        'center',

      justifyContent:
        'center',

      borderRadius:
        radii.xl,
    },

    name: {
      marginTop:
        14,

      color:
        colors.white,

      fontSize:
        25,

      fontWeight:
        '800',
    },

    handle: {
      marginTop: 2,

      color:
        'rgba(255,255,255,0.7)',

      fontSize:
        11,
    },

    rowInner: {
      flex: 1,

      flexDirection:
        'row',

      alignItems:
        'center',

      paddingHorizontal:
        10,

      backgroundColor:
        colors.panel,

      borderRadius:
        radii.md,
    },

    rowIcon: {
      width: 38,
      height: 38,

      alignItems:
        'center',

      justifyContent:
        'center',

      backgroundColor:
        colors.panel2,

      borderRadius:
        12,
    },

    rowLabel: {
      flex: 1,

      marginLeft:
        11,

      color:
        colors.textSoft,

      fontSize:
        13,

      fontWeight:
        '600',
    },

    avatarEditInner: {
      flex: 1,

      alignItems: 'center',
      justifyContent: 'center',

      backgroundColor:
        colors.blue2,

      borderWidth: 3,
      borderColor:
        '#FFF9EF',

      borderRadius: 12,
    },
});

