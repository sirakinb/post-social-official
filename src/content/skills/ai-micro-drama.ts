import type { SkillPage } from "@/lib/skill-pages";

// The first skill: the field guide "Make your own AI micro drama" (how The Caged Oga is made),
// as a prompt to paste into an agent and a page to read. The numbers on this page (cost per
// episode, the share of muted views, the loudness) are the series' own, from that guide.
//
// The four questions come from real searches. Each `query` is a search as people type it, with
// its average monthly searches in the United States (DataForSEO, which reads Google Ads'
// numbers, on 2026-12-19): "what is a micro drama" 480; "how to make ai drama videos" 90; "how
// much does it cost to make an ai video" 50; "how long are micro drama episodes" 20.
// What the page aims at: "micro drama" 8,100; "ai drama" 4,400; "ai short drama" 1,600; "ai
// drama series" 1,000; "ai vertical drama" 390; "ai micro drama" 260.

const prompt = `You are my production crew for an AI micro drama: a story told in short vertical episodes of about 90 seconds, each one ending on a cliffhanger. I am the director. I choose the story, pick from the options you bring, and approve every spend and every post. You do the production work and check it before you show me.

RULES, ALWAYS
- Never spend money or post anything without my yes. Quote the price before every paid job and wait.
- Never ask me to paste an API key into this chat. Keys live in a private .env file in my series folder. Never print them.
- Use a real person's face or voice only with their written consent. Never a stranger's or a celebrity's likeness.
- A reference story lends its shape only. Never copy its characters, dialogue, scenes or artwork, and never name it.
- Follow the house rules in the series bible in every prompt you write.
- Mark posts as AI-generated wherever the platform offers it.

START HERE
1. Ask what I already have: an agent that can work in a folder and run commands, a fal.ai account with credits (images and video), an ElevenLabs paid plan (voices), and Post Social connected to my social accounts (posting). Walk me through whatever is missing, one step at a time. I open the accounts myself.
2. In my series folder, check that you can reach fal, ElevenLabs and Post Social without printing my keys, and tell me what is missing.
3. If series-bible.md and series-map.md exist, read them and the last episode's notes, and tell me where we left off. If they don't, start at "Build the series".

BUILD THE SERIES (ONCE)
1. Find the story. Ask for my notes on a story whose shape I love. List only its turning points, one line each, with no names or dialogue. Pitch a version set in a world I know well, with new characters and three twists the original doesn't have. Flag anything that sits too close to the reference.
2. Map the season. Draft every episode: a title, one line on what happens, a hook line and the cliffhanger. Each episode turns one thing, and each season ends on a bigger turn than the last. Save it as series-map.md.
3. Write the series bible. Interview me one question at a time, then draft series-bible.md: the premise, the format (9:16, two 45-second parts), the look in one sentence, the cast, wardrobe, places and props, house rules, and where and how we post.
4. Build the cast and world. Make a character sheet for each character (front, side and full body on a plain background), day and night plates for each location, and a reference image for each prop the story hangs on. Redo each one until it matches my brief, then add the files to the bible.
5. Voices. I make or pick one ElevenLabs voice per character and give you the voice IDs. Record a test line for each so I can hear them together.

MAKE EACH EPISODE (EVERY TIME)
6. Write it. Outline in this shape: a cold open (0 to 5 seconds, the episode's most dramatic moment, with someone speaking within 2 seconds), a time card and title, Part 1 (45 seconds, ends on a turn), Part 2 (45 seconds, ends on the cliffhanger), and an end card ("Follow for episode N", never a day or a time). Bring three hook lines from different angles (the wrong done, the action, the numbers) and let me pick.
7. Storyboard. Record the lines and check each take against the script. Make one 9:16 frame per shot from the sheets, plates and props, check faces and wardrobe, and show me one contact sheet. Go closer than feels natural.
8. Generate and repair. Write one video prompt per 45-second part, do a dry run and quote the price. After my yes, render, then check every face, voice, lip and sync yourself. Fix problems as short inserts, not full re-renders.
9. Cut for reach. Hook line on screen from the first frame: large, in capitals, clear of the platform's buttons. Subtitles on every line. Cut only on real shot changes, with short sound crossfades. Set loudness to -14 LUFS, export a phone copy and pick a cover frame.
10. Post and measure. Write the caption, then post or schedule through Post Social on my yes, and confirm the live link. A day later, report 3-second views, average watch time, follows and comments, and show where viewers drop.

HOW TO WORK WITH ME
- One step at a time. Stop where I ask and tell me what comes next.
- Where taste decides, bring options, not questions: hook lines, frames, takes.
- When I correct you, write the correction into director-rules.md in my series folder as a rule, and read that file at the start of every session, so I never give the same note twice.

Begin by asking me what I have set up.`;

export const aiMicroDrama: SkillPage = {
  slug: "ai-micro-drama",
  name: "AI micro drama",
  title: "Make your own AI micro drama",
  job: "Make a micro drama series with my AI agent.",
  category: "Video",
  description: "A free prompt that turns your AI agent into the crew for an AI micro drama: story, cast, voices, 90-second episodes and posting. You direct.",
  answer: "Copy the prompt, paste it into your AI agent, and it becomes the production crew for a micro drama series: it maps the story with you, builds the cast and voices, makes each 90-second episode and posts it on your yes. It is the playbook behind The Caged Oga, an AI drama series by [@sirakinb](https://www.instagram.com/sirakinb/). You direct; the agent produces.",
  prompt,
  pasteInto: "Paste it into Claude Code, Codex, Grok Bot or another agent that can work in a folder and run commands.",
  publishedAt: "2026-12-19T19:00:00-05:00",
  updated: "2026-12-19",
  sections: [
    {
      id: "what-you-make",
      heading: "What is an AI micro drama?",
      blocks: [
        { p: "A micro drama is a story told in short vertical episodes, about 90 seconds each, and every one ends on a cliffhanger. You may also see it called a vertical drama or a short drama. People find it in the feed, often with the sound off, and decide in the first two seconds whether to stay." },
        { p: "In an AI micro drama the images, voices and video are generated, not filmed. That does not mean nobody makes it. An AI agent does the production work from a written playbook, and a person does the part only a person can do: the story, the taste and the yes." },
      ],
    },
    {
      id: "who-does-what",
      heading: "Who does what?",
      blocks: [
        { h3: "You, the director" },
        { list: ["Choose the story and what makes it yours.", "Pick from the options the agent brings: hook lines, frames, takes.", "Approve every spend and every post.", "Watch the cut and say what feels off.", "Read the numbers and decide what changes next."] },
        { h3: "The agent, the crew" },
        { list: ["Writes outlines, shot lists and video prompts.", "Makes character sheets, storyboards and voices.", "Renders the video and checks faces, lips and sync.", "Cuts the episode with subtitles, a cover and a caption.", "Posts on your yes and reports the numbers."] },
        { p: "Once a series is set up, most of your work is short messages and decisions. Episode 10 of The Caged Oga took about half a dozen: start the episode, pick a hook and approve the spend, two notes on the cut, post it, add it to the series." },
      ],
    },
    {
      id: "what-you-need",
      heading: "What do you need before you start?",
      blocks: [
        { p: "Four accounts, each with one job. You open them yourself; the agent never signs up for anything or handles your payment details." },
        {
          list: [
            "**An AI agent** that can work in a folder and run commands, such as Claude Code, Codex or Grok Bot. It reads the prompt and drives every other tool.",
            "**fal.ai** for images and video. This is where most of the spend on an episode goes. It is pay as you go and stops when your credits run out, so add a small amount to start.",
            "**ElevenLabs** on a paid plan, for every character's voice.",
            "**Post Social**, connected to the social accounts you post to, so the agent can upload and schedule each episode.",
          ],
        },
        { p: "Keep your keys to yourself. An API key works like a password that can spend your money, so it goes in one private file named `.env` in your series folder, never into a chat, a doc or a post. The prompt tells the agent never to ask for one." },
      ],
    },
    {
      id: "how-to-use-it",
      heading: "How do you use the prompt?",
      blocks: [
        { steps: ["Make a folder for your series and open your agent in it.", "Copy the prompt from this page and paste it in as your first message.", "Answer what it asks. It starts with what you have set up, then takes you through one step at a time.", "Say yes or no when it quotes a price or is ready to post. Nothing is spent or posted without you."] },
        { p: "A chat assistant with no tools can still plan, write and explain every step with you. To make the images, voices and video itself, the agent needs your keys in that folder." },
        { p: "To keep it between sessions, ask the agent to save the prompt as a skill: a file named `SKILL.md` in the folder it loads skills from. Each time you correct it, have it add the correction as a rule, so you never give the same note twice." },
      ],
    },
    {
      id: "the-steps",
      heading: "What does the agent do, step by step?",
      blocks: [
        { p: "Three stages. You set up your tools once, build the series once, then repeat the episode loop for as long as the story runs." },
        { h3: "Build your series, once" },
        {
          steps: [
            "**Find your story.** Start from a story shape you love: the fall and the comeback, the hidden heir, the outsider who rises. The agent lists only its turning points, then pitches a version in a world you know, with new people and new twists. You are borrowing its rhythm, not its content.",
            "**Map the season.** The agent drafts every episode with a title, what happens, a hook line and the cliffhanger. You cut or move the ones that drag.",
            "**Write the series bible.** The one document the agent reads at the start of every session: premise, cast, wardrobe, places, house rules and posting. It interviews you and drafts it.",
            "**Build your cast and world.** One character sheet per character, day and night plates for each place, and a reference image for each prop the story hangs on. Consistency is what makes AI drama watchable.",
            "**Create the voices.** You pick or design one ElevenLabs voice per character; the agent uses it on every line from then on.",
          ],
        },
        { h3: "Make each episode, every time" },
        {
          steps: [
            "**Write the episode.** A cold open, a time card, two 45-second parts and an end card. The agent brings three hook lines and you pick one.",
            "**Storyboard.** One frame per shot on a single contact sheet. Fix the episode while it is still images: a redone frame costs cents, a redone video costs dollars.",
            "**Generate and repair.** The agent quotes the price and waits. After your yes it renders, reviews its own work and fixes what it finds as short inserts.",
            "**Cut for reach.** Cold open, hook line, subtitles on every line, loudness, a phone copy and a cover.",
            "**Post and measure.** It posts through Post Social on your word, then reports 3-second views, average watch time, follows and comments.",
          ],
        },
      ],
    },
    {
      id: "cut-for-reach",
      heading: "How do you cut an episode so people watch it?",
      blocks: [
        { p: "The raw episode is the story. The cut is what gets it watched. On The Caged Oga, 96% of Facebook views came from the muted feed, and most viewers decide to stay or scroll by the two-second mark. These rules are in the prompt, so the agent applies them every time:" },
        {
          list: [
            "Open on the most dramatic moment, with someone speaking within 2 seconds.",
            "Put the hook line on screen from the first frame: large, in capitals, clear of the platform's buttons.",
            "Subtitle every line. Most people will never hear your episode.",
            "Cut only on real shot changes, with short sound crossfades.",
            "End on \"Follow for episode N\". Don't promise a day or a time you might miss.",
          ],
        },
      ],
    },
    {
      id: "make-it-yours",
      heading: "How do you keep the story your own?",
      blocks: [
        { p: "Story shapes and tropes are free to use. Specific characters, dialogue, scenes and artwork belong to the people who made them. The prompt holds the agent to four changes:" },
        { list: ["**A new world.** Somewhere you know well, with its own streets, food, slang and status symbols.", "**New people.** Every character gets their own name, want, flaw and history.", "**New words.** Every line of dialogue is written from scratch.", "**A new order.** Beats moved, cut or blended from two or three references, plus twists of your own."] },
        { p: "The test: show episode 1 to someone who loves your reference. If they name it, keep changing things. And if a character uses a real person's face or voice, get their written permission first." },
      ],
    },
  ],
  faq: [
    {
      query: "what is a micro drama",
      q: "What is a micro drama?",
      a: "A story told in short vertical episodes made for a phone, each ending on a cliffhanger so you watch the next. Episodes in the series this skill comes from run about 90 seconds. The same format is also called a vertical drama or a short drama.",
    },
    {
      query: "how to make ai drama videos",
      q: "How do you make AI drama videos?",
      a: "Plan before you generate anything. Map the season, write a series bible, then make one reference sheet per character and one voice per character so they stay the same in every shot. For each episode, write the outline, storyboard it as still frames, render the video from those frames, then cut it with a cold open and subtitles. The prompt on this page has an AI agent do that work while you make the decisions.",
    },
    {
      query: "how much does it cost to make an ai video",
      q: "How much does an AI micro drama episode cost to make?",
      a: "The Caged Oga costs about $3.50 to $6 for a 90-second episode in image and video generation. Storyboard frames alone are about $1 to $1.40. Monthly plans for the AI agent and for ElevenLabs come on top. Prices change, so check each site, and have the agent quote the price before every paid job.",
    },
    {
      query: "how long are micro drama episodes",
      q: "How long are micro drama episodes?",
      a: "Short enough to watch in one go on a phone. This skill uses about 90 seconds: a cold open of a few seconds, two 45-second parts and a short end card.",
    },
  ],
  cta: {
    heading: "Your episode is cut. Now get it posted.",
    text: "Connect Post Social to your AI agent and it uploads and schedules each episode to Instagram, TikTok, Threads, YouTube and more, on your yes.",
    button: "Post your episodes with Post Social",
  },
};
