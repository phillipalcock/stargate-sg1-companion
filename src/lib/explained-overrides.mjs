// Hand-approved Explained plot overrides. Phil wrote the S01E01 Part 1
// version himself as the format exemplar; it ships exactly as written
// (formatting adapted to the site's rendering, content unchanged).
// Structure: { CODE: { PART_NUMBER: { title, groups: [{ heading, bullets }] } } }
// Bullets are markdown-lite strings; a leading **Lead:** is split out by
// the generator.

export const EXPLAINED_OVERRIDES = {
  S01E01: {
    1: {
      title: 'Opening & Backstory',
      groups: [
        {
          heading: 'Before the show begins (recap of the 1994 Stargate movie)',
          bullets: [
            '**The Stargate:** An ancient, ring-shaped alien portal discovered in Egypt that creates a wormhole to other worlds.',
            "**The Mission:** One year before the series starts, Air Force Colonel Jack O'Neill led a secret military team through the Stargate to **Abydos**, a distant desert planet populated by humans whose ancestors were taken from ancient Earth.",
            "**Defeating Ra:** Abydos was ruled by **Ra**, a powerful alien warlord who posed as the Egyptian sun god. When O'Neill and his team couldn't disarm a nuclear warhead Ra planned to send back to Earth, they used alien teleportation rings to beam (\"ring\") the active bomb onto Ra's pyramid ship as it fled into orbit, killing him and freeing the planet.",
          ],
        },
        {
          heading: 'Who came back, and who stayed',
          bullets: [
            "**The Return:** O'Neill returned to Earth with the only two surviving soldiers from his original team, **Major Charles Kawalsky** and **Lieutenant Louis Ferretti** (the rest of the squad was killed in the fighting against Ra's guards).",
            "**Left Behind:** **Dr. Daniel Jackson**, the Egyptologist who decoded the Stargate's symbols and helped spark the Abydonian rebellion, chose to stay on Abydos. He remained there with **Sha're**, a local woman he fell in love with and married, and her younger brother **Skaara**, who had fought alongside O'Neill during the uprising.",
          ],
        },
        {
          heading: 'Present Day, One Year Later',
          bullets: [
            '**A Shut-Down Program:** Because the Air Force believes Ra is dead and the threat is over, the Stargate Program has been shut down.',
            '**The Mothballed Base:** Deep inside Cheyenne Mountain, Stargate Command is almost completely deserted. Upstairs in the Control Room (Stargate Operations), the monitors, consoles, and computers are powered down and draped in dust sheets.',
            '**The Poker Game:** Down in the massive Embarkation Room, where the Stargate itself sits quiet and unguarded, only a skeleton crew remains. Five Airmen, including **Senior Airman Carol Weterings**, are passing the time at a makeshift card table, eating potato chips and playing poker right in front of the dormant gate.',
          ],
        },
      ],
    },
  },
};
