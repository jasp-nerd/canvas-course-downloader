// Written reviews from the Chrome Web Store, word for word ("…" marks what's left out), read on
// 2026-12-26. Names are shortened to an initial and photos left out: people reviewed the
// extension, they didn't agree to be on this page. `who` only when the review itself says it.
export interface Review {
  name: string;
  date: string;
  text: string;
  who?: string;
}

export const REVIEWS: [Review[], Review[]] = [
  [
    { name: 'Luke W.', date: 'December 2026', text: 'This extension is amazing (and so much better than I was expecting)! It means I now get to retain access to all the course materials I spent so much money on!!! Would seriously recommend to anyone using Canvas!' },
    { name: 'Alyssa', date: 'October 2026', text: "I shouldn't need a chrome extension to do this -.- But I do and this was PERFECT 10/10 no complaints" },
    { name: 'Rachel M.', date: 'July 2026', who: 'Instructor', text: "This is such a timesaver and exactly what I needed as an instructor in Canvas. Canvas course exports don't capture assignment submissions or discussions or announcements. This extension quickly captures all that and organizes it so nicely. Thank you!!" },
    { name: 'Theo G.', date: 'December 2026', text: "This is the most incredible chrome extension I've ever used. Pure magic. Make sure you have some storage free though!" },
    { name: 'Matthew C.', date: 'September 2026', text: 'I just used this and it is very helpful. I am so glad you not only created this, but also made it available at no cost. This has saved me countless hours and I just barely started using it!' },
    { name: 'Anna H.', date: 'April 2026', text: 'Really well done, excellent GitHub documentation, and works right out of the box.' },
    { name: 'Imabanna89', date: 'December 2026', text: 'Love this, class ended + teacher was retiring so getting to keep all the material + sources he gave us to learn outside of class is awesome.' },
    { name: 'Atilla E.', date: 'October 2026', text: 'Practical. Easy to use. Extremely useful for AI RAG. Definitely recommend.' },
  ],
  [
    { name: 'Sofia Z.', date: 'March 2026', who: 'Student', text: "As a student, this extension is super useful and allows me to study for exams more efficiently by importing the material into an AI. It's very well made and works flawlessly! I'm really glad it's free because students can really benefit from it." },
    { name: 'Marie G.', date: 'August 2026', text: 'Helped me download all of the resources I wanted to re-read and save from previous semesters! A lifesaver!' },
    { name: 'Petra S.', date: 'May 2026', who: 'Graduate', text: '… This extension is a HUGE time saver if you need to get your Canvas files or class data onto your hard drive or back it up for any reason. …' },
    { name: 'Molly S.', date: 'December 2026', text: 'literally incredible. fantastic. … thank you infinitely to whoever made this. you saved me hours of manual work.' },
    { name: 'Dominic L.', date: 'September 2026', text: 'Works like a charm! Super intuitive and easy to use—downloaded all my course materials in seconds without any hassle. A massive time-saver. Highly recommend!' },
    { name: 'Jason', date: 'November 2026', text: 'Exceptional plugins! Help me survive a lot of finals since it allows importing into LLM.' },
    { name: 'Thevan M.', date: 'November 2026', text: 'Solid way to get notes leveraged and compiled. Shoutout to the developers for putting this creative tool to use and making it free! …' },
    { name: 'Derex', date: 'May 2026', text: "Works very well and is open source. Not invasive at all and does what it's told. …" },
  ],
];
