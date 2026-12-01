// Server-side question bank. Correct answers never leave the server until a student has submitted.
// `a` is the index of the correct option. Bump BANK_VERSION whenever questions change.
export const BANK_VERSION = 1;

const q = (id, topic, text, options, a) => ({ id, topic, text, options, a });

export const BANK = {
  Python: {
    description: 'Core syntax, data structures, functions and OOP.',
    questions: [
      q('py1', 'Data types', 'What is the output of print(type([]))?', ["<class 'tuple'>", "<class 'dict'>", "<class 'list'>", "<class 'array'>"], 2),
      q('py2', 'Functions', 'Which keyword defines a function in Python?', ['function', 'def', 'fun', 'define'], 1),
      q('py3', 'Data structures', "What does len({'a': 1, 'b': 2}) return?", ['1', '3', '4', '2'], 3),
      q('py4', 'Data types', 'Which of these built-in types is immutable?', ['list', 'dict', 'tuple', 'set'], 2),
      q('py5', 'Comprehensions', 'What is the result of [x * 2 for x in range(3)]?', ['[2, 4, 6]', '[0, 2, 4]', '[0, 1, 2]', '[0, 2, 4, 6]'], 1),
      q('py6', 'Error handling', 'Which block correctly handles a ValueError?', ['try: ... catch ValueError: ...', 'handle ValueError: ...', 'try: ... except ValueError: ...', 'try: ... rescue ValueError: ...'], 2),
      q('py7', 'Strings and slicing', "What does 'abc'[::-1] evaluate to?", ["'abc'", "'cba'", "'bca'", "'acb'"], 1),
      q('py8', 'OOP', 'What is the purpose of __init__ in a Python class?', ['It deletes an instance', 'It declares a static method', 'It imports a module', 'It initialises a new instance'], 3),
    ],
  },
  JavaScript: {
    description: 'Types, arrays, async code and closures.',
    questions: [
      q('js1', 'Types', "What does typeof null return?", ["'null'", "'object'", "'undefined'", "'number'"], 1),
      q('js2', 'Variables', 'Which declaration prevents reassignment of the variable?', ['var', 'let', 'All of them allow reassignment', 'const'], 3),
      q('js3', 'Arrays', 'What does [1, 2, 3].map(x => x * 2) return?', ['6', '[2, 4, 6]', 'undefined', 'The original array, modified'], 1),
      q('js4', 'Type coercion', "What is the value of '5' + 3?", ['8', 'NaN', "'53'", 'TypeError'], 2),
      q('js5', 'Operators', 'What does === check?', ['Value only, with coercion', 'Type only', 'Reference only', 'Value and type, without coercion'], 3),
      q('js6', 'Async', 'What does await do inside an async function?', ['Starts a new thread', 'Pauses that function until the promise settles', 'Cancels the promise', 'Blocks the whole browser'], 1),
      q('js7', 'Closures', 'What is a closure?', ['A function with no parameters', 'A private class field', 'A function that keeps access to variables of its outer scope', 'A way to end a script'], 2),
      q('js8', 'Arrays', 'What does Array.prototype.filter return?', ['The first matching element', 'A new array of the elements that pass the test', 'A boolean', 'The original array, modified'], 1),
    ],
  },
  Java: {
    description: 'Syntax, OOP, collections and exceptions.',
    questions: [
      q('jv1', 'Basics', 'Which is the standard entry-point signature of a Java program?', ['public void main(String args)', 'static int main()', 'public static void main(String[] args)', 'void start(String[] args)'], 2),
      q('jv2', 'Types', 'Which of these is NOT a primitive type in Java?', ['int', 'boolean', 'double', 'String'], 3),
      q('jv3', 'OOP', 'Which keyword is used for a class to inherit from another class?', ['implements', 'extends', 'inherits', 'super'], 1),
      q('jv4', 'Variables', 'What does declaring a variable final mean?', ['It is global', 'It must be static', 'It cannot be reassigned after initialisation', 'It is deleted after use'], 2),
      q('jv5', 'Collections', 'Which collection does NOT allow duplicate elements?', ['ArrayList', 'LinkedList', 'Vector', 'HashSet'], 3),
      q('jv6', 'Exceptions', 'A checked exception must be…', ['Ignored', 'Either caught or declared with throws', 'Declared only in main', 'Used only at runtime'], 1),
      q('jv7', 'Access control', 'Which modifier makes a member visible only inside its own class?', ['public', 'protected', 'private', 'static'], 2),
      q('jv8', 'OOP', 'What is method overloading?', ['A subclass redefining a superclass method', 'A method calling itself', 'Several methods with the same name but different parameters', 'A method without a body'], 2),
    ],
  },
  SQL: {
    description: 'Querying, joins, aggregation and keys.',
    questions: [
      q('sq1', 'Filtering', 'Which clause filters individual rows BEFORE grouping?', ['HAVING', 'GROUP BY', 'ORDER BY', 'WHERE'], 3),
      q('sq2', 'Joins', 'Which join returns only rows that match in both tables?', ['LEFT JOIN', 'INNER JOIN', 'FULL OUTER JOIN', 'CROSS JOIN'], 1),
      q('sq3', 'Aggregation', 'Which expression counts the rows in a table?', ['SUM(*)', 'ROWS()', 'COUNT(*)', 'TOTAL()'], 2),
      q('sq4', 'DDL', 'Which statement removes all rows but keeps the table definition?', ['DROP TABLE t', 'TRUNCATE TABLE t', 'DELETE TABLE t', 'REMOVE FROM t'], 1),
      q('sq5', 'Keys', 'What does a PRIMARY KEY guarantee?', ['Values may repeat', 'Only text can be stored', 'It links to another database', 'Each row is uniquely identified and not NULL'], 3),
      q('sq6', 'Sorting', 'Which clause sorts results from highest to lowest?', ['SORT BY col DESC', 'ORDER BY col DESC', 'ORDER col DOWN', 'GROUP BY col DESC'], 1),
      q('sq7', 'Aggregation', 'What is HAVING used for?', ['Joining tables', 'Filtering rows before aggregation', 'Filtering groups after aggregation', 'Creating an index'], 2),
      q('sq8', 'Indexes', 'What is the main purpose of a database index?', ['To encrypt data', 'To speed up data retrieval', 'To enforce data types', 'To back up a table'], 1),
    ],
  },
  'HTML/CSS': {
    description: 'Markup, selectors, the box model and layout.',
    questions: [
      q('hc1', 'HTML', 'Which element defines the largest heading?', ['<h6>', '<head>', '<title>', '<h1>'], 3),
      q('hc2', 'HTML', 'Which attribute provides alternative text for an image?', ['title', 'src', 'alt', 'caption'], 2),
      q('hc3', 'CSS selectors', 'Which selector targets elements with class="card"?', ['#card', '.card', 'card.', '*card'], 1),
      q('hc4', 'CSS', 'Which property sets the colour of text?', ['font-color', 'text-color', 'fg', 'color'], 3),
      q('hc5', 'Box model', 'In the CSS box model, from the inside outwards, the layers are…', ['padding, content, border, margin', 'content, padding, border, margin', 'content, margin, padding, border', 'border, padding, content, margin'], 1),
      q('hc6', 'Layout', 'What does display: flex do?', ['Hides the element', 'Makes text bold', 'Adds an animation', 'Turns the element into a flexible row/column container'], 3),
      q('hc7', 'Semantic HTML', 'Which element is meant for a block of navigation links?', ['<div>', '<nav>', '<links>', '<menu-bar>'], 1),
      q('hc8', 'Responsive design', 'What are CSS media queries used for?', ['Loading video files', 'Playing audio', 'Applying styles conditionally, e.g. by screen width', 'Querying a database'], 2),
    ],
  },
  React: {
    description: 'Components, state, hooks and rendering.',
    questions: [
      q('rc1', 'JSX', 'What is JSX?', ['A database query language', 'A CSS preprocessor', 'A syntax extension for writing markup inside JavaScript', 'A bundler'], 2),
      q('rc2', 'Hooks', 'Which hook adds state to a function component?', ['useRender', 'useState', 'useStore', 'useVar'], 1),
      q('rc3', 'Rendering', 'What normally causes a component to re-render?', ['Changing a local variable', 'Writing to the console', 'A change in its state or props', 'Scrolling the page'], 2),
      q('rc4', 'Lists', 'Why do list items need a key prop?', ['To style each item', 'To help React identify items between renders', 'To encrypt the items', 'To sort the items'], 1),
      q('rc5', 'Hooks', 'When does useEffect(fn, []) run fn?', ['On every render', 'Never', 'Only on unmount', 'Once, after the first render'], 3),
      q('rc6', 'Props', 'How is data normally passed from a parent to a child component?', ['Through props', 'Through global variables', 'Through refs only', 'Through CSS'], 0),
      q('rc7', 'State updates', 'Which is the correct way to update state based on its previous value?', ['count = count + 1', 'setCount(c => c + 1)', 'this.count++', 'setCount.count++'], 1),
      q('rc8', 'Forms', 'What is a controlled component?', ['A component that never re-renders', 'A class component', 'A component that only uses refs', 'A form input whose value is driven by React state'], 3),
    ],
  },
};
