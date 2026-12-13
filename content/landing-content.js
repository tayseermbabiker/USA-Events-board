// Editable intro + FAQ copy for the USA category pages (rendered by scripts/build-pages.js).
// - `intro`: paragraphs shown at the top of the page (aim for 200-300 words in total).
// - `faq`: 4-5 questions; rendered as a visible FAQ and as FAQPage structured data.
// Keep it factual: describe how Conferix works and what is listed, not claims we can't check.
// Pages without an entry here fall back to the short intro in build-pages.js.
// DRAFT — written Dec 2026 for review.

module.exports = {
  'cme-conferences': {
    intro: [
      'CME/CE conferences are in-person meetings where physicians, nurse practitioners, physician assistants and other clinicians earn continuing education credits while catching up on clinical practice. This page lists upcoming CME conferences across the United States, from one-day regional primary care updates to multi-day national meetings, so you can compare dates, locations and credit offerings in one place.',
      'Each listing shows the dates, the city, and the maximum number of CME/CE credits when the organizer publishes it, with a direct link to the official registration page. Credit totals are the organizer\'s stated maximum; the credits you can actually claim depend on the sessions you attend and on how the activity is accredited.',
      'Accreditation and credit types differ between conferences and professions. Physicians typically look for AMA PRA Category 1 Credit™, while NPs and PAs often need credits recognised by their own certifying bodies. Before you register, confirm on the organizer\'s page that the conference offers the credit type your license or board certification requires, and check your state\'s renewal rules.',
      'When choosing a conference, start with the credits you still need and your renewal deadline, then compare format and travel. Regional one- or two-day meetings keep time away from practice short, while larger multi-day meetings cover more topics and often offer more credits. Check that the sessions match your specialty and patient population, and look at registration fees and early-bird deadlines on the organizer\'s page.',
      'Conferix updates this list twice a week as organizers announce new dates, and removes conferences once they have taken place.',
    ],
    faq: [
      { q: 'What is a CME conference?', a: 'A CME (continuing medical education) conference is an accredited educational meeting where clinicians attend sessions and earn credits that count toward license renewal, board certification or employer requirements. Many conferences are accredited for several professions, often labelled CME/CE.' },
      { q: 'How many CME credits can I earn at a conference?', a: 'It varies by event length and program. One-day regional updates typically offer a smaller number of credits, while multi-day national meetings offer more. Where the organizer publishes a figure, the listing shows it as "Up to N CME/CE credits", which is the maximum available.' },
      { q: 'Do these conferences offer credits for nurse practitioners and physician assistants?', a: 'Many primary care CME/CE conferences are accredited for NPs and PAs as well as physicians, but this differs by event. Check the accreditation statement on the organizer\'s website to confirm the credit type you need before registering.' },
      { q: 'How is this list of CME conferences kept up to date?', a: 'Conferix checks organizer websites twice a week, adds newly announced conferences and removes ones that have already taken place. Dates and credit totals come from the organizers; always confirm final details on the official registration page.' },
      { q: 'Can I get new CME conferences by email?', a: 'Yes. Subscribe with the form on this page and you\'ll get one email every Saturday with upcoming conferences for the week ahead. You can unsubscribe at any time.' },
    ],
  },

  'medical-conferences': {
    intro: [
      'Medical conferences bring together clinicians, researchers, health-system leaders and industry professionals to share new evidence, discuss practice and build professional networks. This page lists upcoming medical and healthcare conferences across the United States, covering both clinical education and the wider health industry.',
      'Industry and leadership events are listed first: congresses on topics such as vaccines, biologics and advanced therapies, rare diseases, patient safety and biotech, which draw scientists, pharma and biotech teams, regulators, investors and hospital leaders. Accredited CME/CE conferences for physicians, nurse practitioners and PAs follow below, with credit information where organizers publish it.',
      'Each listing shows the dates, city and organizer, and links directly to the official registration page, so you can check the program, pricing and accreditation details at the source. If you are mainly looking for continuing education credits, the dedicated CME conferences page lists only accredited CME/CE meetings.',
      'To choose between events, look at who the program is written for: clinical tracks for practising clinicians, scientific sessions for researchers, and partnering or investor sessions for industry teams. Many industry congresses also run an exhibition alongside the conference, which can be useful for meeting suppliers or partners even if you only attend for a day.',
      'Conferix updates this page twice a week as new conferences are announced, and removes events once they have taken place.',
    ],
    faq: [
      { q: 'What is the difference between a medical conference and a CME conference?', a: 'A CME conference is accredited to award continuing education credits to clinicians. "Medical conference" is broader: it also includes industry congresses on topics like vaccines, biotech or patient safety, which may not offer credits but focus on research, partnerships and the business of healthcare.' },
      { q: 'Who attends healthcare industry conferences?', a: 'Attendees typically include researchers and scientists, pharma and biotech teams, hospital and health-system leaders, regulators, investors and technology providers. Clinicians attend too, especially when sessions cover new evidence in their field.' },
      { q: 'Where are these medical conferences held?', a: 'Locations vary by event. Listings currently include conferences in cities such as Boston, Washington DC, Miami, Los Angeles and Philadelphia, plus regional CME meetings across the country. Each listing shows its city.' },
      { q: 'How often is this list updated?', a: 'Twice a week. New conferences are added as organizers announce them, and past events are removed automatically.' },
      { q: 'Can I get upcoming medical conferences by email?', a: 'Yes. Subscribe with the form on this page to receive one email every Saturday with healthcare events for the week ahead. Unsubscribe any time.' },
    ],
  },

  'ai-conferences': {
    intro: [
      'AI conferences cover the fast-moving field of artificial intelligence: applied machine learning, generative AI, AI engineering, infrastructure and the business and policy questions around them. This page lists upcoming AI-focused conferences in the United States for engineers, data scientists, product leaders, executives and investors.',
      'The list mixes large flagship gatherings and more specialised events. Some are deeply technical, with sessions on building and running models in production; others focus on strategy, adoption and the AI industry as a whole. Many of the biggest events take place in San Francisco and the wider Bay Area, with others in New York, Las Vegas and elsewhere.',
      'Each listing shows the dates and city and links directly to the organizer\'s official site, where you can check the agenda, speakers and ticket options. Conferix checks organizer sites twice a week, so new editions appear here once their dates are published, and events drop off after they take place.',
      'When choosing an AI conference, look at the speaker list and session tracks to see whether it leans technical or strategic, and check whether it offers workshops or hands-on labs. Large flagship events give a broad view of the field and the most networking, while smaller specialised events usually go deeper on a single topic such as infrastructure or engineering practice.',
      'If you\'re interested in technology events more broadly, including fintech and enterprise software, see the tech conferences page.',
    ],
    faq: [
      { q: 'What kinds of AI conferences are listed here?', a: 'Conferences focused on artificial intelligence: applied AI and machine learning, generative AI, AI engineering and infrastructure, and AI in specific industries. General tech events that only touch on AI are listed on the tech conferences page instead.' },
      { q: 'Are these AI conferences technical or business-focused?', a: 'Both. Some, such as AI engineering and infrastructure events, are aimed at practitioners building AI systems; others target leaders and investors interested in strategy and adoption. Check each event\'s agenda on the organizer\'s site to see which fits you.' },
      { q: 'Where are the main AI conferences in the US held?', a: 'Many are in San Francisco and the Bay Area, with others in New York, Las Vegas and other cities. Each listing shows its city.' },
      { q: 'How do new AI conferences get added?', a: 'Conferix checks organizer websites twice a week. When a conference publishes dates for its next edition, it appears here automatically.' },
      { q: 'Can I get new AI conferences by email?', a: 'Yes. Subscribe with the form on this page for one email every Saturday with upcoming events for the week ahead.' },
    ],
  },

  'tech-conferences': {
    intro: [
      'Tech conferences are where engineers, product and IT leaders, founders and investors meet to learn about new tools, compare approaches and build their networks. This page lists upcoming technology conferences across the United States, including fintech, AI, data, insurtech and enterprise software events.',
      'Many listings come from the intersection of technology and finance, such as fintech, payments, banking technology and digital assets, alongside AI and data events and broader technology summits. Events range from focused one-day forums to large multi-day festivals and expos.',
      'Each listing shows the dates and city, with a short description where the organizer provides one, and links straight to the official registration page so you can check the agenda and ticket options. AI-focused events also appear on their own AI conferences page, and New York tech events have a dedicated city page.',
      'To pick the right event, compare who it is aimed at (practitioners, executives or investors), how much of the program is hands-on versus keynote talks, and how long it runs. Sector-specific events, such as fintech or insurtech conferences, tend to attract a more focused audience, which helps if you want to meet customers, partners or peers in one industry.',
      'Conferix refreshes this list twice a week, adding newly announced conferences and removing ones that have taken place.',
    ],
    faq: [
      { q: 'Which types of tech conferences are included?', a: 'Professional technology conferences such as fintech, AI and data, insurtech, payments, digital assets and enterprise software events. Casual meetups and community events are not included.' },
      { q: 'Are fintech events counted as tech conferences?', a: 'Yes, when the event is about technology in financial services, for example fintech, payments technology or digital assets. General finance conferences without a technology focus are not listed here.' },
      { q: 'Is there a list of tech events in New York?', a: 'Yes. The New York tech events page lists upcoming technology conferences in NYC, including fintech, AI and data events.' },
      { q: 'How often is the list updated?', a: 'Twice a week. New conferences are added as organizers publish dates, and past events are removed automatically.' },
      { q: 'Can I get new tech conferences by email?', a: 'Yes. Subscribe with the form on this page to get one email every Saturday with tech events for the week ahead.' },
    ],
  },
};
