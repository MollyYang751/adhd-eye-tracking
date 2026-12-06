'use strict';

// Short stories. Each has 3 sentences and 1 question: "What happens next?"
// The answer is not written in the story. The reader must think about it
// (like the stories in Hutt et al., 2023). Sentences are short so each fits on one line.
// "answer" is the number of the correct option (0, 1 or 2).
// The app shuffles the option order on the screen.
//
// Write new stories in the same shape. Keep each sentence under about 60 letters.

const PRACTICE_STORIES = [
  {
    id: 'p1',
    sentences: [
      'Mia forgot her umbrella at home this morning.',
      'At lunch, dark clouds filled the whole sky.',
      'She still had to walk home after school.',
    ],
    options: ['She got wet on the way home.', 'She went swimming in the sea.', 'She bought a new car.'],
    answer: 0,
  },
];

// EASY stories (short, simple words).
const STORIES = [
  {
    id: 's01',
    sentences: [
      'Tom put a pot of water on the stove.',
      'Then his phone rang, and he talked for a long time.',
      'When he came back, the kitchen was full of steam.',
    ],
    options: ['The water was boiling.', 'The water was frozen.', 'The stove was broken.'],
    answer: 0,
  },
  {
    id: 's02',
    sentences: [
      'Lena studied every night for two weeks.',
      'She asked her teacher many questions after class.',
      'On the day of the test, she felt calm and ready.',
    ],
    options: ['She did well on the test.', 'She forgot to go to school.', 'She lost her shoes.'],
    answer: 0,
  },
  {
    id: 's03',
    sentences: [
      'The dog stood by the door and looked at Sam.',
      'It held its leash in its mouth.',
      'Its tail moved fast from side to side.',
    ],
    options: ['The dog wanted to go for a walk.', 'The dog wanted to take a bath.', 'The dog was sleeping.'],
    answer: 0,
  },
  {
    id: 's04',
    sentences: [
      'Anna planted small seeds in a pot in spring.',
      'She gave them water and put them in the sun.',
      'A few weeks later, she looked at the pot again.',
    ],
    options: ['Small green plants were growing.', 'The pot was full of fish.', 'The seeds turned into rocks.'],
    answer: 0,
  },
  {
    id: 's05',
    sentences: [
      'The bus was late, and Ben had a meeting at nine.',
      'He looked at his watch again and again.',
      'At last he saw a taxi coming down the street.',
    ],
    options: ['He waved to stop the taxi.', 'He went back to bed.', 'He started to paint the bus.'],
    answer: 0,
  },
  {
    id: 's06',
    sentences: [
      'Grandma baked a big chocolate cake.',
      'She put candles on top and turned off the lights.',
      'Everyone in the room started to sing.',
    ],
    options: ['It was a birthday party.', 'It was a math class.', 'It was a football game.'],
    answer: 0,
  },
  {
    id: 's07',
    sentences: [
      'Leo left his ice cream on the table outside.',
      'The sun was very hot that afternoon.',
      'He came back to get it after one hour.',
    ],
    options: ['The ice cream had melted.', 'The ice cream was bigger.', 'The ice cream was very cold.'],
    answer: 0,
  },
  {
    id: 's08',
    sentences: [
      'Nora heard a small sound from under the car.',
      'She bent down and saw two shining eyes.',
      'A little gray kitten was hiding there.',
    ],
    options: ['She gently helped the kitten out.', 'She drove away very fast.', 'She started to sing loudly.'],
    answer: 0,
  },
  {
    id: 's09',
    sentences: [
      'The lights in the house went out at night.',
      'Max could not see anything in the dark room.',
      'He walked slowly to the kitchen drawer.',
    ],
    options: ['He took out a flashlight.', 'He took out a sandwich.', 'He took out a pair of socks.'],
    answer: 0,
  },
  {
    id: 's10',
    sentences: [
      'Sara saved money from her job for one year.',
      'She looked at many photos of beaches online.',
      'Then she packed a bag with summer clothes.',
    ],
    options: ['She went on a trip to the beach.', 'She went skiing in the snow.', 'She sold her house.'],
    answer: 0,
  },
  {
    id: 's11',
    sentences: [
      'Jake did not sleep at all last night.',
      'In the morning class, his eyes kept closing.',
      'His head slowly moved down to the desk.',
    ],
    options: ['He fell asleep in class.', 'He ran a long race.', 'He started to dance.'],
    answer: 0,
  },
  {
    id: 's12',
    sentences: [
      'Emma wore a heavy coat, a hat and gloves.',
      'Outside, white snow covered the trees.',
      'She took her sled and walked up the hill.',
    ],
    options: ['She rode the sled down the hill.', 'She swam in the lake.', 'She picked summer flowers.'],
    answer: 0,
  },
  {
    id: 's13',
    sentences: [
      'The restaurant was full, and people were waiting.',
      'A waiter carried many plates at the same time.',
      'Suddenly, his foot hit the leg of a chair.',
    ],
    options: ['Some plates fell on the floor.', 'He started to fly.', 'The chair began to talk.'],
    answer: 0,
  },
  {
    id: 's14',
    sentences: [
      'Omar found an old key in his garden.',
      'In the garage, there was a box with a lock.',
      'He brought the key to the box.',
    ],
    options: ['He tried to open the box.', 'He threw the box in the river.', 'He ate the key.'],
    answer: 0,
  },
  {
    id: 's15',
    sentences: [
      "Kim's phone showed only one percent battery.",
      'She had to call her mother before dinner.',
      'She looked around the room for her charger.',
    ],
    options: ['She plugged in her phone.', 'She put the phone in water.', 'She gave the phone to a dog.'],
    answer: 0,
  },
  {
    id: 's16',
    sentences: [
      'The team practiced hard every day for months.',
      'In the final game, the score was tied.',
      'In the last second, Maya kicked the ball.',
    ],
    options: ['The ball went into the goal.', 'The ball turned into a bird.', 'Maya went home to cook.'],
    answer: 0,
  },
  {
    id: 's17',
    sentences: [
      'Paul forgot to close the window before he left.',
      'In the afternoon, a strong storm came.',
      'When he got home, he looked at the floor.',
    ],
    options: ['The floor was wet from the rain.', 'The floor was covered in sand.', 'The floor was painted blue.'],
    answer: 0,
  },
  {
    id: 's18',
    sentences: [
      'Rosa wanted to make a fruit salad.',
      'She washed apples, bananas and grapes.',
      'Then she took a sharp knife from the drawer.',
    ],
    options: ['She cut the fruit into pieces.', 'She cut her hair.', 'She cut the curtains.'],
    answer: 0,
  },
  {
    id: 's19',
    sentences: [
      'The baby had cried for almost an hour.',
      'Dad warmed a bottle of milk in the kitchen.',
      'He sat down and held the baby close.',
    ],
    options: ['The baby drank the milk and was calm.', 'The baby drove a car.', 'The baby read a newspaper.'],
    answer: 0,
  },
  {
    id: 's20',
    sentences: [
      'Ivan was walking in the forest at evening.',
      'The sky got darker, and he could not see the path.',
      'He took out his phone and opened the map.',
    ],
    options: ['He used the map to find his way.', 'He used the map to cook food.', 'He threw the phone away.'],
    answer: 0,
  },
];
// HARDER stories (TOEFL-like words, longer sentences, and 3 answers that all
// sound possible at first). Only one answer fits ALL 3 sentences.
const HARD_STORIES = [
  {
    id: 'h01',
    sentences: [
      'The archaeologist carefully brushed the soil away from the fragile pottery.',
      'Its surface showed symbols that matched an ancient trade language.',
      'Yet similar pieces had never been found this far from the coast.',
    ],
    options: ['She suspected merchants had once traveled inland to this site.', 'She decided the pottery had been made very recently.', 'She concluded the symbols were simply decoration.'],
    answer: 0,
  },
  {
    id: 'h02',
    sentences: [
      'The new medication lowered blood pressure in nearly every trial patient.',
      'However, several participants reported severe dizziness each morning.',
      'Regulators therefore requested an additional study before approval.',
    ],
    options: ['The company had to examine the side effects more closely.', 'The drug was sold in pharmacies the next week.', 'The patients stopped having high blood pressure forever.'],
    answer: 0,
  },
  {
    id: 'h03',
    sentences: [
      'For decades, the river supplied water to farms throughout the valley.',
      'Recently, a dam was constructed far upstream to generate electricity.',
      'This summer, farmers noticed their wells were unusually shallow.',
    ],
    options: ['Less water was reaching the valley because of the dam.', 'Heavy rain had flooded the farms that summer.', 'The farmers had moved their fields closer to the river.'],
    answer: 0,
  },
  {
    id: 'h04',
    sentences: [
      'The economist predicted that lower interest rates would boost spending.',
      'Instead, many families saved their money because they feared job losses.',
      'As a result, store sales remained weak for the entire year.',
    ],
    options: ['People were too worried about the future to spend.', 'The lower interest rates made shopping much more popular.', 'Stores raised their prices because demand was so strong.'],
    answer: 0,
  },
  {
    id: 'h05',
    sentences: [
      'Bees usually visit flowers that reflect ultraviolet light.',
      'Scientists painted some petals with a coating that blocks this light.',
      'Over the following week, they counted the visits to each flower.',
    ],
    options: ['The painted flowers received fewer visits from bees.', 'The bees visited only the painted flowers.', 'The flowers grew much taller than usual.'],
    answer: 0,
  },
  {
    id: 'h06',
    sentences: [
      'The ancient city had survived wars, droughts and several earthquakes.',
      'Its decline began only after traders discovered a faster sea route.',
      'Within a century, most merchants had abandoned its busy markets.',
    ],
    options: ['The city lost importance because trade moved elsewhere.', 'A sudden earthquake destroyed the whole city overnight.', 'The merchants returned because the city became richer.'],
    answer: 0,
  },
  {
    id: 'h07',
    sentences: [
      'The engineer noticed tiny cracks spreading along the old bridge.',
      'Each winter, water entered the cracks, froze and then expanded.',
      'She recommended closing the bridge before the coldest months arrived.',
    ],
    options: ['She feared the ice would make the damage much worse.', 'She wanted to build a swimming area under the bridge.', 'She believed cold weather would repair the cracks.'],
    answer: 0,
  },
  {
    id: 'h08',
    sentences: [
      'Students who slept fewer than six hours recalled fewer vocabulary words.',
      'Those who studied in the evening and then slept well recalled the most.',
      'The researchers tested both groups again one week later.',
    ],
    options: ['The well-rested group still remembered more words.', 'Both groups had forgotten every single word.', 'The tired group suddenly remembered the most words.'],
    answer: 0,
  },
  {
    id: 'h09',
    sentences: [
      'The island had no native mammals except a few species of bats.',
      'Sailors later introduced rats, which quickly multiplied in the forests.',
      'Soon, the number of ground-nesting birds declined dramatically.',
    ],
    options: ['The rats were probably eating the birds’ eggs.', 'The bats had started building nests on the ground.', 'The birds had moved to the island from other places.'],
    answer: 0,
  },
  {
    id: 'h10',
    sentences: [
      'The startup offered its software free of charge for the first year.',
      'Thousands of companies signed up and built their workflows around it.',
      'In the second year, the startup introduced a monthly subscription fee.',
    ],
    options: ['Most companies paid because switching would be difficult.', 'The companies had never actually used the software.', 'The startup gave every customer a refund for the first year.'],
    answer: 0,
  },
  {
    id: 'h11',
    sentences: [
      'The painting was believed to be a masterpiece from the sixteenth century.',
      'A chemical analysis, however, revealed a pigment invented in 1850.',
      'The museum quietly removed the label that named the famous artist.',
    ],
    options: ['The painting was likely a later copy or forgery.', 'The artist had lived for more than three hundred years.', 'The museum decided the painting was worth much more.'],
    answer: 0,
  },
  {
    id: 'h12',
    sentences: [
      'The glacier had been shrinking slowly for most of the last century.',
      'In the past decade, warmer summers greatly accelerated its melting.',
      'Villages downstream now face floods in spring and shortages in autumn.',
    ],
    options: ['The melting glacier has made the water supply less stable.', 'The glacier has grown and blocked the river completely.', 'The villages now have the same amount of water all year.'],
    answer: 0,
  },
  {
    id: 'h13',
    sentences: [
      'The candidate led every opinion poll by a comfortable margin.',
      'On election day, a severe storm kept many young voters at home.',
      'Most of her supporters, according to surveys, were under thirty.',
    ],
    options: ['Her victory became much less certain than the polls suggested.', 'The storm guaranteed that she would win easily.', 'Older voters stayed home because of the storm.'],
    answer: 0,
  },
  {
    id: 'h14',
    sentences: [
      'Octopuses can change color within a fraction of a second.',
      'Surprisingly, their eyes contain only one type of light receptor.',
      'Biologists therefore wondered how they match colors so accurately.',
    ],
    options: ['The animals might sense color in a way not yet understood.', 'Octopuses never change color in the wild.', 'Biologists proved that octopuses see exactly like humans.'],
    answer: 0,
  },
  {
    id: 'h15',
    sentences: [
      'The factory replaced half of its workers with automated machines.',
      'Production increased, but the machines required expert maintenance.',
      'The company soon advertised for technicians with advanced training.',
    ],
    options: ['Automation created a need for workers with different skills.', 'The factory no longer needed any employees at all.', 'The machines repaired themselves without any help.'],
    answer: 0,
  },
  {
    id: 'h16',
    sentences: [
      'Early sailors navigated mainly by observing the positions of stars.',
      'On cloudy nights, they often relied on the direction of ocean swells.',
      'The invention of the magnetic compass reduced this uncertainty.',
    ],
    options: ['Sailors could find direction even when the sky was hidden.', 'Sailors stopped traveling at night after the compass appeared.', 'The compass made the stars easier to see.'],
    answer: 0,
  },
  {
    id: 'h17',
    sentences: [
      'The language was spoken by only a few hundred elderly villagers.',
      'A linguist recorded their stories and created the first dictionary.',
      'Ten years later, the local school began offering lessons in it.',
    ],
    options: ['Younger people had a chance to learn the language.', 'The language disappeared before the dictionary was finished.', 'The villagers stopped telling their traditional stories.'],
    answer: 0,
  },
  {
    id: 'h18',
    sentences: [
      'The city planted thousands of trees along its busiest streets.',
      'Summer temperatures in those areas fell by almost three degrees.',
      'Hospitals reported a noticeable change during the next heat wave.',
    ],
    options: ['Fewer people were treated for heat-related illness.', 'Many more people became sick from the cold.', 'The trees caused the heat wave to become stronger.'],
    answer: 0,
  },
  {
    id: 'h19',
    sentences: [
      'The telescope detected a regular dimming in a distant star’s light.',
      'The dimming repeated precisely every eleven days.',
      'Astronomers proposed that an object was passing in front of the star.',
    ],
    options: ['A planet was probably orbiting the star.', 'The star had exploded and completely disappeared.', 'The telescope had been pointed at the wrong sky.'],
    answer: 0,
  },
  {
    id: 'h20',
    sentences: [
      'The author’s first novel was rejected by eleven different publishers.',
      'She revised it for two years, cutting nearly half of the chapters.',
      'The twelfth publisher accepted it and printed a small first edition.',
    ],
    options: ['Her careful revisions likely improved the book.', 'She gave up writing after the first rejection.', 'The publishers asked her to make the book twice as long.'],
    answer: 0,
  },
  {
    id: 'h21',
    sentences: [
      'The hospital introduced a new checklist before every surgery.',
      'Nurses had to confirm the patient\u2019s name, allergies and procedure.',
      'After one year, the number of serious mistakes was reviewed.',
    ],
    options: ['The checklist had reduced the number of errors.', 'The surgeons stopped doing operations completely.', 'The patients were asked to write the checklist.'],
    answer: 0,
  },
  {
    id: 'h22',
    sentences: [
      'The coastal town depended almost entirely on fishing for its income.',
      'Over several years, the fish population declined because of overfishing.',
      'Many young residents began moving to larger cities for work.',
    ],
    options: ['The town\u2019s population and economy started to shrink.', 'The town became famous for its huge fish markets.', 'The fish population grew because people left.'],
    answer: 0,
  },
  {
    id: 'h23',
    sentences: [
      'The violinist practiced the difficult passage hundreds of times.',
      'During the concert, her hands were trembling from nervousness.',
      'Nevertheless, her fingers moved through the notes almost automatically.',
    ],
    options: ['Her long practice helped her play well despite her nerves.', 'She forgot the music and left the stage.', 'The audience asked her to play a different instrument.'],
    answer: 0,
  },
  {
    id: 'h24',
    sentences: [
      'Researchers gave one group of mice a running wheel in their cage.',
      'The other group lived in identical cages without any wheel.',
      'Later, both groups were tested on how quickly they learned a maze.',
    ],
    options: ['The active mice probably learned the maze faster.', 'The mice without a wheel could not see the maze.', 'The running wheel made the mice forget everything.'],
    answer: 0,
  },
  {
    id: 'h25',
    sentences: [
      'The museum installed motion sensors to protect its rare manuscripts.',
      'Each night, the alarm rang although the rooms were completely empty.',
      'Technicians discovered that warm air from the heaters triggered the sensors.',
    ],
    options: ['They adjusted the sensors or moved the heaters.', 'They removed the manuscripts from the museum forever.', 'They decided ghosts were walking through the rooms.'],
    answer: 0,
  },
  {
    id: 'h26',
    sentences: [
      'A small bakery began selling bread at half price after six o’clock.',
      'Previously, it had thrown away a large amount of unsold bread each evening.',
      'Within a month, evening customers had doubled.',
    ],
    options: ['The bakery wasted much less bread than before.', 'The bakery stopped baking bread in the morning.', 'Customers complained that the bread was too cheap.'],
    answer: 0,
  },
  {
    id: 'h27',
    sentences: [
      'The marathon runner trained for months at a high mountain camp.',
      'The thin air forced her body to produce more red blood cells.',
      'She then competed in a race held at sea level.',
    ],
    options: ['Her body carried oxygen more efficiently during the race.', 'She could not breathe at all at sea level.', 'She decided to stop running after the first kilometer.'],
    answer: 0,
  },
  {
    id: 'h28',
    sentences: [
      'The government reduced the price of public transport by fifty percent.',
      'Traffic jams in the city center decreased within a few months.',
      'However, buses during rush hour became extremely crowded.',
    ],
    options: ['The city needed to add more buses at busy times.', 'People stopped using buses completely.', 'Car traffic increased because of cheaper buses.'],
    answer: 0,
  },
  {
    id: 'h29',
    sentences: [
      'The chemist accidentally left a dish of bacteria uncovered overnight.',
      'The next morning, a mold had grown near the edge of the dish.',
      'Around the mold, all the bacteria had died.',
    ],
    options: ['The mold probably produced a substance that kills bacteria.', 'The bacteria had eaten the mold during the night.', 'The dish had become too cold for anything to live.'],
    answer: 0,
  },
  {
    id: 'h30',
    sentences: [
      'The software update promised to make the phone battery last longer.',
      'After installing it, many users reported that their phones felt slower.',
      'Engineers explained that the update reduced the processor’s speed.',
    ],
    options: ['The company saved battery by limiting performance.', 'The phones became faster than ever before.', 'The update had no effect on the phones at all.'],
    answer: 0,
  },
  {
    id: 'h31',
    sentences: [
      'The wolf population in the national park had disappeared by 1930.',
      'Without predators, the number of deer increased dramatically.',
      'Young trees along the rivers were eaten before they could grow.',
    ],
    options: ['Bringing wolves back might help the trees recover.', 'The deer started hunting the remaining wolves.', 'The rivers became full of new young trees.'],
    answer: 0,
  },
  {
    id: 'h32',
    sentences: [
      'The student read the textbook chapter three times before the exam.',
      'Her friend instead tested herself with practice questions each day.',
      'On the exam, the questions required applying ideas to new situations.',
    ],
    options: ['The friend who practiced retrieval probably did better.', 'Both students forgot to bring a pen to the exam.', 'Reading three times guaranteed a perfect score.'],
    answer: 0,
  },
  {
    id: 'h33',
    sentences: [
      'A new airport was built far outside the historic city.',
      'Hotels near the old airport soon reported fewer guests.',
      'Meanwhile, construction began on hotels close to the new terminal.',
    ],
    options: ['Business moved toward the area around the new airport.', 'The old airport became busier than ever.', 'Tourists stopped traveling to the city entirely.'],
    answer: 0,
  },
  {
    id: 'h34',
    sentences: [
      'The farmer planted the same crop in the same field for many years.',
      'Each year, the harvest became smaller and the soil looked poorer.',
      'An expert advised her to grow beans there for one season.',
    ],
    options: ['Changing the crop could restore nutrients to the soil.', 'Beans would turn the field into a desert.', 'The expert wanted her to stop farming forever.'],
    answer: 0,
  },
  {
    id: 'h35',
    sentences: [
      'The detective noticed that the guard dog had not barked that night.',
      'The thief had entered through the front door without breaking it.',
      'Nothing valuable seemed to be missing from the house.',
    ],
    options: ['The visitor was probably someone the dog already knew.', 'The dog had barked loudly at the stranger.', 'The thief broke the door with a heavy tool.'],
    answer: 0,
  },
  {
    id: 'h36',
    sentences: [
      'The company allowed employees to work from home three days a week.',
      'Office costs dropped, and surveys showed that workers were more satisfied.',
      'Managers, however, worried that teamwork was becoming weaker.',
    ],
    options: ['They planned regular office days for team meetings.', 'They closed the company because workers were unhappy.', 'They required everyone to work at home every day.'],
    answer: 0,
  },
  {
    id: 'h37',
    sentences: [
      'The ship’s captain received a warning about icebergs in the area.',
      'He decided to keep the same high speed to arrive on schedule.',
      'That night, the lookout saw a huge shape directly ahead.',
    ],
    options: ['The ship was in serious danger of a collision.', 'The shape was a friendly whale waving hello.', 'The captain had slowed down hours earlier.'],
    answer: 0,
  },
  {
    id: 'h38',
    sentences: [
      'Children who learned two languages early often switched easily between tasks.',
      'Researchers suspected that changing languages trained mental flexibility.',
      'They tested adults who had learned a second language late in life.',
    ],
    options: ['They wanted to know if the benefit appears at any age.', 'They believed adults could never learn languages.', 'They tested the children’s parents’ eyesight instead.'],
    answer: 0,
  },
  {
    id: 'h39',
    sentences: [
      'The volcano had been quiet for nearly three hundred years.',
      'Recently, scientists measured small earthquakes and rising ground beneath it.',
      'Officials prepared evacuation plans for the nearby towns.',
    ],
    options: ['They feared the volcano might erupt soon.', 'They believed the volcano had become completely extinct.', 'They wanted the towns to grow larger near the volcano.'],
    answer: 0,
  },
  {
    id: 'h40',
    sentences: [
      'The library replaced late fees with a simple reminder system.',
      'Many experts predicted that people would stop returning books on time.',
      'After one year, the number of returned books actually increased.',
    ],
    options: ['Removing fees encouraged people to come back to the library.', 'The library lost almost all of its books.', 'Readers stopped borrowing books entirely.'],
    answer: 0,
  },
  {
    id: 'h41',
    sentences: [
      "The city planted thousands of trees along its busiest streets.",
      "Summer temperatures in those neighborhoods had been the highest in the region.",
      "Within a few years, the young trees grew wide enough to shade the sidewalks.",
    ],
    options: ["The streets became noticeably cooler on hot afternoons.", "The neighborhoods became much hotter than before.", "The city removed the trees because they were too small."],
    answer: 0,
  },
  {
    id: 'h42',
    sentences: [
      "A small bakery started selling its bread online for the first time.",
      "Customers from other cities quickly began placing large orders.",
      "The owner had only one oven and two employees.",
    ],
    options: ["The bakery struggled to bake enough bread for all the orders.", "The bakery closed its website after the first day.", "Customers stopped buying bread from the bakery."],
    answer: 0,
  },
  {
    id: 'h43',
    sentences: [
      "The researchers asked one group of students to sleep after studying.",
      "Another group stayed awake for the same number of hours.",
      "The next morning, both groups took the same memory test.",
    ],
    options: ["The students who slept remembered more of the material.", "Both groups forgot everything they had studied.", "The students who stayed awake refused to take the test."],
    answer: 0,
  },
  {
    id: 'h44',
    sentences: [
      "The river had flooded the village almost every spring for decades.",
      "Engineers finally built a tall wall of earth along the riverbank.",
      "The next spring brought the heaviest rains in fifty years.",
    ],
    options: ["The wall kept most of the water away from the houses.", "The village moved to the top of a mountain.", "The river dried up completely that year."],
    answer: 0,
  },
  {
    id: 'h45',
    sentences: [
      "The museum allowed visitors to touch copies of ancient statues.",
      "Before this, only experts were allowed near the original pieces.",
      "Teachers soon began bringing their classes on regular trips.",
    ],
    options: ["Children became more interested in ancient history.", "The museum closed all of its exhibitions.", "The original statues were sold to private collectors."],
    answer: 0,
  },
  {
    id: 'h46',
    sentences: [
      "The company let its workers choose their own working hours.",
      "Managers worried that nobody would come to important meetings.",
      "After six months, they compared the results with the year before.",
    ],
    options: ["The teams finished their projects as well as before, or better.", "The company stopped having any workers at all.", "Every worker decided to work only at night."],
    answer: 0,
  },
  {
    id: 'h47',
    sentences: [
      "A farmer noticed that his cows produced more milk in quiet barns.",
      "He moved the noisy machines to a building farther away.",
      "He also began playing soft music during milking time.",
    ],
    options: ["The cows became calmer and gave more milk.", "The cows refused to enter the barn again.", "The farmer sold all of his cows the next day."],
    answer: 0,
  },
  {
    id: 'h48',
    sentences: [
      "The small island depended completely on ships for its fresh food.",
      "A strong storm damaged the only harbor in early winter.",
      "Repairs were expected to take at least two months.",
    ],
    options: ["The islanders had to find other ways to get food.", "The islanders received more food than ever before.", "The storm made the harbor bigger and safer."],
    answer: 0,
  },
  {
    id: 'h49',
    sentences: [
      "The athlete had won every race in her region for three years.",
      "At the national championship, she faced much faster runners.",
      "She trained twice as hard during the months before the event.",
    ],
    options: ["She ran her fastest time ever, even if she did not win.", "She decided never to run again before the race started.", "The other runners all became slower than her."],
    answer: 0,
  },
  {
    id: 'h50',
    sentences: [
      "The scientist left a dish of bacteria uncovered over the weekend.",
      "When he returned, mold was growing in one corner of the dish.",
      "Around the mold, the bacteria had completely disappeared.",
    ],
    options: ["He wondered if the mold produced something that killed bacteria.", "He decided that mold helps bacteria grow faster.", "He thought the bacteria had eaten all of the mold."],
    answer: 0,
  },
  {
    id: 'h51',
    sentences: [
      "The town replaced its streetlights with brighter, cheaper lamps.",
      "Residents soon complained that they could no longer see the stars.",
      "Some also said the light kept them awake at night.",
    ],
    options: ["The town considered softer lights that point downward.", "The residents asked for even brighter lamps.", "The stars became easier to see than ever."],
    answer: 0,
  },
  {
    id: 'h52',
    sentences: [
      "The young chef entered a cooking contest with a simple family recipe.",
      "The other chefs used rare and expensive ingredients.",
      "The judges said they wanted food that tells a personal story.",
    ],
    options: ["The young chef's simple dish impressed the judges.", "The young chef was not allowed to cook at all.", "The judges only tasted the most expensive dishes."],
    answer: 0,
  },
  {
    id: 'h53',
    sentences: [
      "The old bridge was built for horses and small carts.",
      "Today, heavy trucks cross it hundreds of times every day.",
      "Inspectors recently found deep cracks in its stone supports.",
    ],
    options: ["The city limited heavy trucks on the bridge until repairs.", "The trucks made the bridge stronger over time.", "The inspectors decided the cracks were a good sign."],
    answer: 0,
  },
  {
    id: 'h54',
    sentences: [
      "The app reminded users to drink water every hour.",
      "Many people turned off the reminders after only a few days.",
      "The designers changed the reminders to appear only after long meetings.",
    ],
    options: ["More people kept the reminders turned on.", "Users stopped drinking water completely.", "The app deleted itself from every phone."],
    answer: 0,
  },
  {
    id: 'h55',
    sentences: [
      "The forest had not had a fire for more than a century.",
      "Dry branches and leaves had piled up on the ground for years.",
      "Then, a hot and windy summer arrived with almost no rain.",
    ],
    options: ["The risk of a large forest fire became very high.", "The forest became too wet to burn.", "The dry branches turned into fresh green trees."],
    answer: 0,
  },
  {
    id: 'h56',
    sentences: [
      "The student always studied with music playing loudly.",
      "Before an important exam, she tried studying in a silent room.",
      "She found that she could focus for much longer periods.",
    ],
    options: ["She changed how she studied for later exams.", "She decided that silence made studying impossible.", "She stopped studying and only listened to music."],
    answer: 0,
  },
  {
    id: 'h57',
    sentences: [
      "The hospital started sending text reminders before appointments.",
      "Before this, many patients forgot their visits and never came.",
      "Doctors often had empty hours in their schedules.",
    ],
    options: ["Fewer patients missed their appointments.", "Patients stopped coming to the hospital at all.", "The doctors had to work much longer nights."],
    answer: 0,
  },
  {
    id: 'h58',
    sentences: [
      "Divers found an old ship resting on the bottom of the lake.",
      "The cold, fresh water had protected its wooden body from damage.",
      "Historians believed it had sunk about two hundred years ago.",
    ],
    options: ["The historians planned to study the well-preserved ship.", "The ship floated back to the surface by itself.", "The divers found that the ship was built last year."],
    answer: 0,
  },
  {
    id: 'h59',
    sentences: [
      "The coffee shop began giving a discount to customers with their own cups.",
      "Each month, it had been throwing away thousands of paper cups.",
      "Many regular customers liked the idea and changed their habits.",
    ],
    options: ["The shop used far fewer paper cups than before.", "The shop stopped selling coffee completely.", "Customers started bringing more paper cups with them."],
    answer: 0,
  },
  {
    id: 'h60',
    sentences: [
      "The two neighbors argued for months about a tall fence between their gardens.",
      "One summer, a storm knocked the fence down completely.",
      "While cleaning up together, they began talking for the first time in years.",
    ],
    options: ["The neighbors started to get along better.", "The neighbors built a fence twice as tall.", "The storm made the neighbors move to another city."],
    answer: 0,
  },
];

