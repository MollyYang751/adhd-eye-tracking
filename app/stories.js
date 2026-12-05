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
];

