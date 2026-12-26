import { useTranslations } from 'next-intl';
import styles from './GuestWelcomeBanner.module.css';

const palette = {
  dog: '#dfa88f',
  dogLight: '#f1c0a3',
  dogEar: '#ad795f',
  dogShadow: '#c78f78',
  dogMuzzle: '#f7d8bd',
  gecko: '#accc85',
  geckoLight: '#c9dfa5',
  geckoShadow: '#7a9d65',
  bird: '#b1d5bb',
  birdLight: '#c7e0b7',
  birdWing: '#79b3a5',
  birdChest: '#e1e9b4',
  fish: '#a5d9cd',
  fishFin: '#6daead',
  fishLight: '#d2efdd',
  eye: '#36473b',
  gold: '#eed298',
} as const;

function HabitatMedallion({ children, animal }: { children: React.ReactNode; animal: string }) {
  return (
    <svg
      viewBox="0 0 122 122"
      className={styles.medallion}
      aria-hidden="true"
      focusable="false"
      data-animal-illustration={animal}
    >
      <circle cx="61" cy="61" r="60" className={styles.disc} />
      <path d="M 10,39 A 55,55 0 0 1 105,29" className={styles.arc} fill="none" strokeWidth="1.5" />
      {children}
    </svg>
  );
}

/** Illustration vectorielle originale : quatre familles d'animaux, sans photo ni requête réseau. */
export function GuestWelcomeBanner({ className }: { className?: string }) {
  const t = useTranslations('guest');
  return (
    <div className={[styles.banner, className].filter(Boolean).join(' ')} data-testid="guest-welcome-banner">
      <div className={styles.animals}>
        <HabitatMedallion animal="dog">
          <g transform="translate(11 22)">
            <ellipse cx="50" cy="83" rx="45" ry="4" className={styles.ground} />
            <g className={styles.dogBody}>
              <path className={styles.dogTail} d="M72 64 C91 65 101 47 96 38" stroke={palette.dog} strokeWidth="12" strokeLinecap="round" fill="none" />
              <path d="M24 48 C36 36 67 39 75 49 C85 58 87 73 80 78 C42 83 21 81 18 70 C15 61 17 53 24 48Z" fill={palette.dog} />
              <path d="M58 58 C72 56 81 65 81 74 C86 79 80 81 71 81 C60 81 55 77 55 74Z" fill={palette.dogShadow} />
              <path d="M26 60 C34 58 38 61 38 69 L37 77 C43 81 38 83 31 83 C22 83 21 79 23 75Z" fill={palette.dogLight} />
              <path d="M12 23 C17 6 37 2 47 14 C55 23 53 43 43 49 C40 53 26 54 18 46 C11 45 2 41 2 34 C3 28 8 26 12 23Z" fill={palette.dogLight} />
              <path d="M2 32 C9 27 20 29 25 36 C26 45 19 49 10 46 C3 43 0 38 2 32Z" fill={palette.dogMuzzle} />
              <path d="M43 12 C55 13 57 23 53 34 C49 47 39 49 35 38 C33 29 35 16 43 12Z" fill={palette.dogEar} />
              <ellipse cx="4.5" cy="33.5" rx="4.5" ry="3.5" fill={palette.eye} />
              <ellipse className={styles.blink} cx="25.5" cy="23.5" rx="2.5" ry="3.5" fill={palette.eye} />
              <path d="M6 42 Q16 46 22 39" stroke={palette.dogEar} strokeWidth="1.8" fill="none" strokeLinecap="round" />
              <path d="M32 50 Q42 54 51 48" stroke={palette.birdWing} strokeWidth="5" fill="none" strokeLinecap="round" />
              <circle cx="43" cy="55" r="3" fill={palette.gold} />
            </g>
          </g>
        </HabitatMedallion>
        <HabitatMedallion animal="gecko">
          <g transform="translate(10 25)">
            <ellipse cx="51" cy="80" rx="46" ry="4.5" className={styles.ground} />
            <g className={styles.geckoBody}>
              <path className={styles.geckoTail} d="M65 51 C93 53 108 68 97 76 C85 85 75 71 84 67" stroke={palette.geckoLight} strokeWidth="10" strokeLinecap="round" fill="none" />
              <path d="M35 36 C47 26 68 31 76 42 C83 55 75 65 60 65 C45 64 28 57 26 47 C26 42 30 39 35 36Z" fill={palette.gecko} />
              {[['M41 49 L30 58 L15 56','M15 56 l7 -5 m-7 5 l7 0 m-7 0 l7 5'], ['M56 60 L47 74 L38 70','M38 70 l7 -5 m-7 5 l7 0 m-7 0 l7 5'], ['M58 37 L70 22 L82 24','M82 24 l7 -5 m-7 5 l7 0 m-7 0 l7 5']].map(([leg, toes]) => (
                <g key={leg} fill="none" stroke={palette.geckoLight} strokeLinecap="round" strokeLinejoin="round">
                  <path d={leg} strokeWidth="6" /><path d={toes} strokeWidth="2" />
                </g>
              ))}
              <path d="M4 22 C10 10 30 12 40 22 C50 32 41 48 31 51 C17 52 1 44 1 36 C0 30 1 26 4 22Z" fill={palette.geckoLight} />
              <ellipse cx="12" cy="35.5" rx="4" ry="2.5" fill={palette.gecko} />
              <g className={styles.blink}>
                <ellipse cx="30.5" cy="28" rx="7.5" ry="8" fill={palette.birdChest} />
                <ellipse cx="31" cy="27.5" rx="3" ry="6.5" fill={palette.geckoShadow} />
                <ellipse cx="31" cy="27" rx="1.3" ry="4" fill={palette.eye} />
              </g>
              <path d="M5 40 Q16 47 27 41" fill="none" stroke={palette.geckoShadow} strokeWidth="1.8" strokeLinecap="round" />
              {[[49,41,3.5,2.5],[60,49,3,2.5],[66,39,2.5,2],[43,50,3,2.5],[69,58,2.5,2],[20,17,2,1.5]].map(([cx, cy, rx, ry]) => (
                <ellipse key={cx} cx={cx} cy={cy} rx={rx} ry={ry} fill={palette.geckoShadow} />
              ))}
            </g>
          </g>
        </HabitatMedallion>
        <HabitatMedallion animal="bird">
          <g>
            <path d="M20 91 H101" stroke={palette.geckoShadow} strokeWidth="3" strokeLinecap="round" />
            <g className={styles.birdBody}>
              <path d="M58 81 L56 91 H64 M72 81 L70 91 H78" fill="none" stroke={palette.dogEar} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M40 69 L15 88 L28 62 L42 56Z" fill={palette.birdWing} />
              <ellipse cx="61.5" cy="61.5" rx="30.5" ry="24.5" fill={palette.bird} />
              <ellipse cx="83.5" cy="36.5" rx="18.5" ry="17.5" fill={palette.birdLight} />
              <ellipse cx="84" cy="55.5" rx="9" ry="14.5" fill={palette.birdChest} />
              <path d="M100 30 L112 36 L100 40Z" fill={palette.gold} />
              <ellipse className={styles.blink} cx="89.5" cy="32" rx="2.5" ry="3" fill={palette.eye} />
              <g className={styles.birdWing}>
                <path d="M54 49 L33 40 L20 57 L38 73 L59 68Z" fill={palette.birdWing} />
                <ellipse cx="54.5" cy="56" rx="11.5" ry="10" fill={palette.bird} />
              </g>
              <path d="M81 22 L76 14 L83 18" stroke={palette.birdLight} strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        </HabitatMedallion>
        <HabitatMedallion animal="fish">
          <g transform="translate(9 26)">
            <g className={styles.fishSwim}>
              <path className={styles.fishTail} d="M76 34 C88 23 101 15 105 14 C106 24 102 35 98 42 C103 50 106 58 104 62 C93 60 83 49 76 42Z" fill={palette.fishFin} />
              <path d="M28 19 C38 2 54 2 68 20 C55 24 40 25 28 19Z M29 55 C43 73 58 72 65 54 C52 54 41 55 29 55Z" fill={palette.fishFin} />
              <path d="M2 39 C10 22 30 12 48 15 C64 16 75 28 84 38 C72 51 60 63 42 62 C23 62 7 53 2 39Z" fill={palette.fish} />
              <path d="M28 19 C38 17 42 27 42 37 C43 48 40 56 33 60" fill="none" stroke={palette.fishLight} strokeWidth="5" strokeLinecap="round" />
              <path d="M48 40 C59 31 67 35 64 40 C61 48 53 50 48 40Z" fill={palette.fishFin} />
              <circle cx="21.5" cy="33.5" r="5.5" fill={palette.fishLight} />
              <circle cx="21" cy="33" r="3" fill={palette.eye} />
              <path d="M3 43 L10 45" stroke={palette.fishFin} strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>
          <g fill="none" stroke={palette.fish} strokeWidth="1.5">
            <circle className={styles.bubble} cx="7" cy="77" r="2.2" />
            <circle className={styles.bubble} cx="15" cy="58" r="3.4" />
            <circle className={styles.bubble} cx="20" cy="40" r="2.7" />
          </g>
        </HabitatMedallion>
      </div>
      <p className={styles.caption}>{t('entryCompanions')}</p>
    </div>
  );
}
