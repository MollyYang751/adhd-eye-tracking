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
