/**
 * High-quality DSA Question Bank for ExamPrepAI
 * Covers 8 Core Topics: Arrays, Strings, Hashing, Binary Search, Linked List, Trees, Graphs, Dynamic Programming
 * Difficulties: Easy, Medium, Hard
 * Includes 15 designated diagnostic assessment questions.
 */

const seedQuestions = [
  // 1. ARRAYS - Easy (Assessment)
  {
    slug: "arrays-max-element",
    title: "Find Maximum Element in an Array",
    description: "What is the optimal time complexity to find the maximum element in an unsorted array of size n without additional auxiliary space?",
    topic: "Arrays",
    difficulty: "Easy",
    options: [
      "O(n log n) by sorting",
      "O(n) by a single linear pass",
      "O(log n) using divide and conquer",
      "O(1) using pointers"
    ],
    correctAnswer: 1,
    explanation: "In an unsorted array, every element must be inspected at least once. A single linear scan comparing each element against the current maximum takes O(n) time and O(1) auxiliary space.",
    hints: [
      "Consider whether any element can be safely skipped if the array is unsorted.",
      "Track the maximum seen so far in a single variable during one iteration."
    ],
    tags: ["arrays", "linear-scan", "fundamentals"],
    prerequisites: ["Basic Loops", "Array Indexing"],
    isAssessmentQuestion: true
  },

  // 2. ARRAYS - Medium (Assessment)
  {
    slug: "arrays-two-sum",
    title: "Two Sum Target Lookup",
    description: "Given an unsorted array of integers, which approach finds if there exist two numbers that add up to a specific target in expected O(n) time?",
    topic: "Arrays",
    difficulty: "Medium",
    options: [
      "Two nested loops checking all pairs",
      "Sorting the array followed by binary search for each element",
      "Hash map storing seen values and their indices",
      "Linear scan checking adjacent pairs only"
    ],
    correctAnswer: 2,
    explanation: "By storing each visited element in a hash map, we can check if its complement (target - current) has already been seen in average O(1) time, yielding overall O(n) time.",
    hints: [
      "For every element x, what exact value are you looking for?",
      "Which data structure gives average O(1) lookup time for the complement?"
    ],
    tags: ["arrays", "hash-map", "two-sum"],
    prerequisites: ["Arrays", "Hash Tables"],
    isAssessmentQuestion: true
  },

  // 3. ARRAYS - Hard
  {
    slug: "arrays-trapping-rain-water",
    title: "Trapping Rain Water",
    description: "What is the most space-efficient time-optimal technique to compute the total rainwater trapped between elevation bars represented by an array?",
    topic: "Arrays",
    difficulty: "Hard",
    options: [
      "Dynamic programming with two auxiliary arrays in O(n) space",
      "Two-pointer technique maintaining left_max and right_max in O(1) space",
      "Monotonic stack in O(n^2) space",
      "Brute force scanning every elevation in O(n^2) time"
    ],
    correctAnswer: 1,
    explanation: "The two-pointer technique uses left and right pointers while tracking left_max and right_max. By moving the pointer with the smaller boundary inward, water trapped at each index is computed in O(n) time and O(1) auxiliary space.",
    hints: [
      "Water level at any index depends on min(max_left, max_right) - height[i].",
      "Can two pointers moving towards each other track the limiting boundary?"
    ],
    tags: ["arrays", "two-pointers", "hard-dsa"],
    prerequisites: ["Arrays", "Two Pointers"],
    isAssessmentQuestion: false
  },

  // 4. STRINGS - Easy
  {
    slug: "strings-valid-palindrome",
    title: "Valid Palindrome Checking",
    description: "Which two-pointer strategy best determines if a string is a palindrome after ignoring non-alphanumeric characters in O(n) time and O(1) space?",
    topic: "Strings",
    difficulty: "Easy",
    options: [
      "Reverse the string and compare character by character",
      "Place one pointer at start and one at end, moving inwards while comparing valid characters",
      "Build a recursion tree checking substrings",
      "Use a hash map to count character frequencies only"
    ],
    correctAnswer: 1,
    explanation: "Starting two pointers at both ends and moving them inwards while skipping non-alphanumeric characters checks palindromic symmetry in O(n) time with zero extra string allocations.",
    hints: [
      "A palindrome reads the same backwards and forwards.",
      "Pointers at the extremities can compare symmetry directly."
    ],
    tags: ["strings", "two-pointers"],
    prerequisites: ["Strings", "Two Pointers"],
    isAssessmentQuestion: false
  },

  // 5. STRINGS - Medium
  {
    slug: "strings-longest-substring-no-repeat",
    title: "Longest Substring Without Repeating Characters",
    description: "Which algorithmic pattern efficiently solves the Longest Substring Without Repeating Characters in O(n) time?",
    topic: "Strings",
    difficulty: "Medium",
    options: [
      "Divide and conquer by splitting string in half",
      "Sliding window using a hash map or hash set of character indices",
      "Generating all O(n^2) substrings and verifying uniqueness",
      "Suffix tree construction only"
    ],
    correctAnswer: 1,
    explanation: "A sliding window expands the right pointer. When a duplicate character is encountered, the left pointer jumps past the previous occurrence of that character using a hash map, maintaining O(n) time.",
    hints: [
      "Think of a contiguous window [left, right] that expands and contracts.",
      "When a duplicate appears inside the window, where should the left boundary move?"
    ],
    tags: ["strings", "sliding-window", "hash-map"],
    prerequisites: ["Strings", "Sliding Window", "Hash Tables"],
    isAssessmentQuestion: false
  },

  // 6. HASHING - Easy (Assessment)
  {
    slug: "hashing-first-non-repeating",
    title: "First Non-Repeating Character",
    description: "How can you find the first non-repeating character in a string in linear time?",
    topic: "Hashing",
    difficulty: "Easy",
    options: [
      "Nested loops comparing each character against all others",
      "Two passes: first count frequencies in a hash map, then scan string to find first with count 1",
      "Sort the string and pick the first distinct element",
      "Use binary search over character ASCII values"
    ],
    correctAnswer: 1,
    explanation: "First pass counts frequency of each character in O(n) using a hash table. Second pass iterates through the original string in O(n) and returns the first character whose stored count equals 1.",
    hints: [
      "Frequency counting requires one pass.",
      "How do you preserve the original string's ordering?"
    ],
    tags: ["hashing", "frequency-map"],
    prerequisites: ["Hash Maps", "Strings"],
    isAssessmentQuestion: true
  },

  // 7. HASHING - Medium (Assessment)
  {
    slug: "hashing-subarray-sum-k",
    title: "Subarray Sum Equals K",
    description: "To count total continuous subarrays whose sum equals K in O(n) time, what auxiliary data structure and concept should be used?",
    topic: "Hashing",
    difficulty: "Medium",
    options: [
      "Sliding window with two pointers (works for negative numbers)",
      "Prefix sums stored in a hash map tracking prefix sum frequencies",
      "Priority queue storing current subarray sums",
      "Segment tree with range sum queries"
    ],
    correctAnswer: 1,
    explanation: "If prefix_sum[j] - prefix_sum[i] = K, then the subarray between i and j sums to K. Storing counts of running prefix sums in a hash map allows instantaneous lookup of (current_sum - K) in O(1) per element, handling negatives properly.",
    hints: [
      "Can sliding window handle negative integers?",
      "If current sum is S, what earlier prefix sum would make the difference equal K?"
    ],
    tags: ["hashing", "prefix-sum", "subarrays"],
    prerequisites: ["Prefix Sums", "Hash Maps"],
    isAssessmentQuestion: true
  },

  // 8. HASHING - Hard
  {
    slug: "hashing-longest-consecutive-sequence",
    title: "Longest Consecutive Sequence in Unsorted Array",
    description: "How can the length of the longest consecutive elements sequence (e.g. [100, 4, 200, 1, 3, 2] -> 4) be found in strictly O(n) time?",
    topic: "Hashing",
    difficulty: "Hard",
    options: [
      "Sort the array in O(n log n) and count streaks",
      "Insert all numbers into a hash set; only start counting streak from x if (x - 1) is NOT in set",
      "Build a Disjoint Set Union (DSU) with O(n^2) edges",
      "Use a binary search tree to query predecessors"
    ],
    correctAnswer: 1,
    explanation: "By populating a hash set and checking `!set.has(x - 1)`, we ensure we only start counting streaks from the beginning of a sequence. Each element is visited at most twice, achieving strictly O(n) time.",
    hints: [
      "How do you avoid recounting elements that are in the middle of a streak?",
      "Only initiate streak counting if x is the true beginning of a run."
    ],
    tags: ["hashing", "hash-set", "optimal-time"],
    prerequisites: ["Hash Sets"],
    isAssessmentQuestion: false
  },

  // 9. BINARY SEARCH - Easy (Assessment)
  {
    slug: "bs-prerequisite-condition",
    title: "Core Condition for Binary Search",
    description: "Under which condition is classic binary search directly applicable to a search space?",
    topic: "Binary Search",
    difficulty: "Easy",
    options: [
      "The elements must be stored in a linked list",
      "The search space must be sorted or exhibit a monotonic predicate",
      "The number of elements must always be an exact power of two",
      "All elements must be distinct positive integers"
    ],
    correctAnswer: 1,
    explanation: "Binary search eliminates half the candidate elements at each step by comparing against the midpoint, which strictly requires monotonic order or a binary predicate (True/False transition).",
    hints: [
      "What allows us to definitively discard one half of the candidates?",
      "Can we safely discard half if the array is randomly shuffled?"
    ],
    tags: ["binary-search", "monotonicity"],
    prerequisites: ["Arrays", "Divide and Conquer"],
    isAssessmentQuestion: true
  },

  // 10. BINARY SEARCH - Medium (Assessment)
  {
    slug: "bs-first-occurrence",
    title: "First and Last Occurrence in Sorted Array",
    description: "When modifying binary search to find the FIRST occurrence of a target in a sorted array containing duplicates, what should be done when array[mid] == target?",
    topic: "Binary Search",
    difficulty: "Medium",
    options: [
      "Immediately return mid because target is found",
      "Record mid as a candidate and continue searching in the right half (low = mid + 1)",
      "Record mid as a candidate and continue searching in the left half (high = mid - 1)",
      "Perform a linear scan from index 0 to mid"
    ],
    correctAnswer: 2,
    explanation: "To find the first occurrence, when array[mid] == target, save mid as the best answer so far and shift the search range to the left half (high = mid - 1) to check if an even earlier occurrence exists.",
    hints: [
      "Could an earlier match exist before mid?",
      "Which boundary should you shrink while preserving candidate answers?"
    ],
    tags: ["binary-search", "boundary-search"],
    prerequisites: ["Binary Search"],
    isAssessmentQuestion: true
  },

  // 11. BINARY SEARCH - Hard
  {
    slug: "bs-search-rotated-sorted",
    title: "Search in Rotated Sorted Array",
    description: "In an array sorted in ascending order and then rotated at an unknown pivot, how does binary search maintain O(log n) time without finding the pivot first?",
    topic: "Binary Search",
    difficulty: "Hard",
    options: [
      "At least one half [low..mid] or [mid..high] is always strictly sorted; check if target lies within that sorted half",
      "Always search both halves recursively",
      "Rotate the array back to sorted order in O(1) time",
      "Use interpolation search instead"
    ],
    correctAnswer: 0,
    explanation: "When a sorted array is rotated, dividing it at any index mid guarantees that at least one half is normally sorted. We test if target falls in that sorted half; if yes, we narrow the window there, else we search the other half.",
    hints: [
      "Compare nums[low] with nums[mid] to determine which half is normally sorted.",
      "Once you know the sorted half, testing if the target is in its range is trivial."
    ],
    tags: ["binary-search", "rotated-array"],
    prerequisites: ["Binary Search"],
    isAssessmentQuestion: false
  },

  // 12. LINKED LIST - Easy (Assessment)
  {
    slug: "ll-cycle-detection",
    title: "Cycle Detection in Linked List",
    description: "Which algorithm detects whether a linked list contains a cycle using O(1) auxiliary memory?",
    topic: "Linked List",
    difficulty: "Easy",
    options: [
      "Hash set of visited node addresses",
      "Floyd's Tortoise and Hare (slow and fast pointers)",
      "Reversing the linked list and checking if head equals tail",
      "Recursive traversal counting visited nodes"
    ],
    correctAnswer: 1,
    explanation: "Floyd's algorithm moves a slow pointer 1 step and a fast pointer 2 steps per iteration. If a cycle exists, the fast pointer will eventually lap and meet the slow pointer inside the loop in O(n) time and O(1) space.",
    hints: [
      "Two runners on a circular track will eventually meet if one is faster.",
      "How fast should the pointers move relative to each other?"
    ],
    tags: ["linked-list", "two-pointers", "floyd-cycle"],
    prerequisites: ["Linked List Fundamentals"],
    isAssessmentQuestion: true
  },

  // 13. LINKED LIST - Medium (Assessment)
  {
    slug: "ll-reverse-list",
    title: "In-Place Iterative Reverse of Singly Linked List",
    description: "How many pointer variables are required to reverse a singly linked list in-place in a single iterative pass?",
    topic: "Linked List",
    difficulty: "Medium",
    options: [
      "1 pointer (head)",
      "2 pointers (curr, next)",
      "3 pointers (prev, curr, next)",
      "O(n) pointers stored in an array"
    ],
    correctAnswer: 2,
    explanation: "Iteratively reversing pointers requires tracking: `prev` (to re-point curr.next), `curr` (node currently being updated), and `next` (temporary store to avoid losing reference to the rest of the list).",
    hints: [
      "When you flip `curr.next = prev`, you lose reference to the remainder of the list unless you saved it.",
      "Track previous, current, and next nodes."
    ],
    tags: ["linked-list", "in-place", "reversal"],
    prerequisites: ["Linked List Nodes & Pointers"],
    isAssessmentQuestion: true
  },

  // 14. LINKED LIST - Hard
  {
    slug: "ll-merge-k-sorted",
    title: "Merge K Sorted Linked Lists",
    description: "What is the optimal time complexity to merge k sorted linked lists with a total of N nodes?",
    topic: "Linked List",
    difficulty: "Hard",
    options: [
      "O(N * k) by merging lists one by one sequentially",
      "O(N log k) using a Min-Heap (priority queue) of size k",
      "O(N^2) using bubble sort",
      "O(k log N) using quicksort"
    ],
    correctAnswer: 1,
    explanation: "A min-heap containing the head node of each of the k lists allows extraction of the minimum node in O(log k). Repeating this for all N nodes yields O(N log k) total time.",
    hints: [
      "At any time, you only need to compare the smallest available node from each of the k lists.",
      "Which heap or divide-and-conquer strategy optimizes multi-way merging?"
    ],
    tags: ["linked-list", "heap", "priority-queue"],
    prerequisites: ["Linked Lists", "Heaps"],
    isAssessmentQuestion: false
  },

  // 15. TREES - Easy (Assessment)
  {
    slug: "trees-max-depth",
    title: "Maximum Depth of Binary Tree",
    description: "What is the recurrence relation to find the maximum depth of a binary tree rooted at node T?",
    topic: "Trees",
    difficulty: "Easy",
    options: [
      "depth(T) = depth(T.left) + depth(T.right)",
      "depth(T) = 1 + max(depth(T.left), depth(T.right))",
      "depth(T) = 1 + min(depth(T.left), depth(T.right))",
      "depth(T) = depth(T.left) * depth(T.right)"
    ],
    correctAnswer: 1,
    explanation: "The depth of a tree is 1 (for the root itself) plus the maximum depth of its left and right subtrees. The base case is a null node with depth 0.",
    hints: [
      "Every node contributes 1 unit of depth.",
      "The longest path takes the deeper branch."
    ],
    tags: ["trees", "recursion", "dfs"],
    prerequisites: ["Binary Tree Representation", "Recursion"],
    isAssessmentQuestion: true
  },

  // 16. TREES - Medium (Assessment)
  {
    slug: "trees-bst-lca",
    title: "Lowest Common Ancestor in BST",
    description: "Given a Binary Search Tree (BST) and two nodes p and q with p.val < q.val, how do you determine if the current root is their Lowest Common Ancestor (LCA)?",
    topic: "Trees",
    difficulty: "Medium",
    options: [
      "If root.val is smaller than both p.val and q.val",
      "If root.val is greater than both p.val and q.val",
      "If p.val <= root.val <= q.val, current root is the LCA",
      "By calculating subtree depths of both nodes"
    ],
    correctAnswer: 2,
    explanation: "In a BST, if both p and q are smaller than root, LCA is in left subtree. If both are larger, LCA is in right subtree. If root falls between p and q (p.val <= root.val <= q.val), paths diverge and root is the LCA.",
    hints: [
      "Utilize the BST ordering property (left < root < right).",
      "At what node do the search paths for p and q split in different directions?"
    ],
    tags: ["trees", "bst", "lca"],
    prerequisites: ["Binary Search Tree Properties"],
    isAssessmentQuestion: true
  },

  // 17. TREES - Hard
  {
    slug: "trees-max-path-sum",
    title: "Binary Tree Maximum Path Sum",
    description: "In the Binary Tree Maximum Path Sum problem (where a path can start and end at any node), how does post-order traversal track the answer?",
    topic: "Trees",
    difficulty: "Hard",
    options: [
      "Global max checks node.val + left_gain + right_gain; function returns node.val + max(left_gain, right_gain)",
      "Function returns node.val + left_gain + right_gain to its parent",
      "Level order traversal summing positive nodes only",
      "Greedy path descent starting at the root"
    ],
    correctAnswer: 0,
    explanation: "At each node, we can form a full arch (left_gain + node.val + right_gain) to update the global maximum path sum. However, to extend a path up to the parent, the node can only return its own value plus the maximum of ONE of its subtrees (clamped to 0 if negative).",
    hints: [
      "Can a path branch in both directions when ascending to a parent node?",
      "Distinguish between the path that turns at the current node vs. path continuing upwards."
    ],
    tags: ["trees", "dfs", "recursion", "hard-dsa"],
    prerequisites: ["Binary Trees", "DFS Post-Order"],
    isAssessmentQuestion: false
  },

  // 18. GRAPHS - Easy (Assessment)
  {
    slug: "graphs-representation",
    title: "Adjacency List vs Adjacency Matrix",
    description: "For a sparse graph with V vertices and E edges where E is much smaller than V^2, which representation is more space-efficient?",
    topic: "Graphs",
    difficulty: "Easy",
    options: [
      "Adjacency Matrix taking O(V^2) space",
      "Adjacency List taking O(V + E) space",
      "Edge List taking O(V * E) space",
      "Both require identical space"
    ],
    correctAnswer: 1,
    explanation: "An adjacency list stores only actual existing edges for each vertex, requiring O(V + E) space, which is far superior to an Adjacency Matrix's fixed O(V^2) grid when E << V^2.",
    hints: [
      "Consider how many empty cells an NxN matrix has when edges are sparse.",
      "Adjacency lists only store edges that truly exist."
    ],
    tags: ["graphs", "graph-representation", "space-complexity"],
    prerequisites: ["Graph Basics"],
    isAssessmentQuestion: true
  },

  // 19. GRAPHS - Medium (Assessment)
  {
    slug: "graphs-bfs-shortest-path",
    title: "Shortest Path in Unweighted Graph",
    description: "Which graph traversal algorithm finds the shortest path between two vertices in terms of number of edges in an unweighted graph?",
    topic: "Graphs",
    difficulty: "Medium",
    options: [
      "Depth-First Search (DFS)",
      "Breadth-First Search (BFS)",
      "Prim's Algorithm",
      "Topological Sort"
    ],
    correctAnswer: 1,
    explanation: "BFS explores vertices level by level in order of their distance from the source. The first time the destination vertex is visited in BFS is guaranteed to be via the path with the fewest edges.",
    hints: [
      "Which traversal explores neighbors layer-by-layer like ripples in water?",
      "DFS goes deep along one branch and may find a much longer path first."
    ],
    tags: ["graphs", "bfs", "shortest-path"],
    prerequisites: ["Graph Traversal", "Queues"],
    isAssessmentQuestion: true
  },

  // 20. GRAPHS - Hard
  {
    slug: "graphs-detect-cycle-directed",
    title: "Cycle Detection in a Directed Graph",
    description: "Which approach reliably detects a cycle in a DIRECTED graph?",
    topic: "Graphs",
    difficulty: "Hard",
    options: [
      "Standard BFS checking if any visited node is seen again",
      "3-color DFS (Unvisited, Visiting/In-Stack, Visited) finding a Back Edge",
      "Checking if total edges E > V - 1",
      "Disjoint Set Union (DSU) without modification"
    ],
    correctAnswer: 1,
    explanation: "In directed graphs, seeing a previously visited node does not necessarily imply a cycle (it could be cross/forward edge). A cycle exists if and only if DFS encounters a node currently in the active recursion call stack (a Back Edge), modeled via 3-color states.",
    hints: [
      "Does a cross-edge between two independent branches in a DAG constitute a cycle?",
      "You need to know if an ancestor in the active recursion chain is being reached."
    ],
    tags: ["graphs", "dfs", "cycle-detection", "directed-graphs"],
    prerequisites: ["DFS", "Recursion Stack"],
    isAssessmentQuestion: false
  },

  // 21. DYNAMIC PROGRAMMING - Easy (Assessment)
  {
    slug: "dp-memoization-definition",
    title: "Core Concept of Memoization in DP",
    description: "In Dynamic Programming, what is the primary purpose of memoization?",
    topic: "Dynamic Programming",
    difficulty: "Easy",
    options: [
      "Sorting subproblem inputs before processing",
      "Storing results of expensive function calls to avoid recomputing overlapping subproblems",
      "Converting recursion directly into parallel multi-threaded processes",
      "Replacing all arrays with linked lists to save memory"
    ],
    correctAnswer: 1,
    explanation: "Memoization caches the output of subproblems when they are first computed. If the same subproblem is encountered again, the cached result is returned in O(1) time, eliminating exponential redundant work.",
    hints: [
      "Consider the recursion tree for Fibonacci numbers.",
      "What if you wrote down results in a table so you never computed fib(3) twice?"
    ],
    tags: ["dp", "memoization", "overlapping-subproblems"],
    prerequisites: ["Recursion"],
    isAssessmentQuestion: true
  },

  // 22. DYNAMIC PROGRAMMING - Medium (Assessment)
  {
    slug: "dp-01-knapsack",
    title: "0/1 Knapsack State Representation",
    description: "What state variables typically define the subproblem dp[i][w] in the classic 0/1 Knapsack problem?",
    topic: "Dynamic Programming",
    difficulty: "Medium",
    options: [
      "Maximum value considering the first i items with remaining weight capacity w",
      "Minimum items needed to reach exactly weight w",
      "Average cost of items sorted up to index i",
      "Binary flag indicating whether item i can fit in capacity w"
    ],
    correctAnswer: 0,
    explanation: "In 0/1 Knapsack, dp[i][w] represents the maximum achievable profit considering a subset of the first i items with total allowed weight w. For each item, we decide either to exclude it (dp[i-1][w]) or include it (val[i] + dp[i-1][w-wt[i]]).",
    hints: [
      "You must choose whether to take or leave each item.",
      "What two constraints define where you are: item index and available weight."
    ],
    tags: ["dp", "knapsack", "subproblem-design"],
    prerequisites: ["Dynamic Programming Basics"],
    isAssessmentQuestion: true
  },

  // 23. DYNAMIC PROGRAMMING - Medium (Assessment)
  {
    slug: "dp-lis-optimal-complexity",
    title: "Longest Increasing Subsequence (LIS)",
    description: "While standard dynamic programming solves Longest Increasing Subsequence in O(n^2), which advanced approach reduces it to O(n log n)?",
    topic: "Dynamic Programming",
    difficulty: "Medium",
    options: [
      "Divide and conquer by splitting array in halves",
      "Patience sorting maintaining tails array updated via Binary Search",
      "Breadth-first search over all permutations",
      "Two pointers from both ends"
    ],
    correctAnswer: 1,
    explanation: "By maintaining a `tails` array where tails[i] stores the smallest tail of all increasing subsequences of length i+1, binary search can find the replacement index for each incoming element in O(log n), totaling O(n log n).",
    hints: [
      "Can we track the smallest ending value for increasing subsequences of each length?",
      "Because the tails array is always strictly sorted, which search algorithm applies?"
    ],
    tags: ["dp", "lis", "binary-search"],
    prerequisites: ["DP", "Binary Search"],
    isAssessmentQuestion: true
  },

  // 24. DYNAMIC PROGRAMMING - Hard
  {
    slug: "dp-edit-distance",
    title: "Edit Distance (Levenshtein Distance)",
    description: "Given two strings word1 and word2, what are the three operations evaluated at dp[i][j] when word1[i-1] != word2[j-1]?",
    topic: "Dynamic Programming",
    difficulty: "Hard",
    options: [
      "1 + min(Insert: dp[i][j-1], Delete: dp[i-1][j], Replace: dp[i-1][j-1])",
      "max(dp[i-1][j], dp[i][j-1])",
      "1 + dp[i-1][j-1] only",
      "dp[i-1][j] + dp[i][j-1] - dp[i-1][j-1]"
    ],
    correctAnswer: 0,
    explanation: "When characters mismatch, we take 1 plus the minimum of: Insert (dp[i][j-1]), Delete (dp[i-1][j]), or Replace (dp[i-1][j-1]).",
    hints: [
      "Each of the 3 allowed operations costs 1 step.",
      "Which prior subproblems represent deletion, insertion, and substitution?"
    ],
    tags: ["dp", "edit-distance", "strings-dp"],
    prerequisites: ["2D DP"],
    isAssessmentQuestion: false
  },

  // 25. ARRAYS - Medium
  {
    slug: "arrays-container-most-water",
    title: "Container With Most Water",
    description: "Given heights of vertical lines, how does the two-pointer approach find maximum water area in O(n) time?",
    topic: "Arrays",
    difficulty: "Medium",
    options: [
      "Start with left at 0, right at n-1; always advance the pointer pointing to the shorter line inward",
      "Always advance the pointer pointing to the taller line inward",
      "Sort lines by height and calculate area between adjacent ones",
      "Nested loops testing all pairs of lines"
    ],
    correctAnswer: 0,
    explanation: "Area is limited by the shorter line: (right - left) * min(h[left], h[right]). Moving the taller pointer cannot increase the height limit but strictly decreases width. Therefore, we must move the shorter pointer inward to have any hope of finding a larger area.",
    hints: [
      "Width decreases on every step.",
      "Can moving the taller line ever produce a larger area with a smaller width?"
    ],
    tags: ["arrays", "two-pointers"],
    prerequisites: ["Arrays", "Two Pointers"],
    isAssessmentQuestion: false
  },

  // 26. TREES - Medium
  {
    slug: "trees-level-order-traversal",
    title: "Binary Tree Level Order Traversal",
    description: "Which data structure is standard for implementing level-order (breadth-first) traversal of a binary tree?",
    topic: "Trees",
    difficulty: "Medium",
    options: [
      "Stack (LIFO)",
      "Queue (FIFO)",
      "Priority Queue (Heap)",
      "Hash Map"
    ],
    correctAnswer: 1,
    explanation: "A Queue (First-In, First-Out) ensures nodes at depth d are visited and their children at depth d+1 are enqueued in order, achieving level-by-level traversal in O(n) time.",
    hints: [
      "Nodes discovered first should be processed first.",
      "FIFO order matches level-by-level ordering."
    ],
    tags: ["trees", "bfs", "queue"],
    prerequisites: ["Binary Trees", "Queues"],
    isAssessmentQuestion: false
  },

  // 27. GRAPHS - Hard
  {
    slug: "graphs-kruskal-mst",
    title: "Kruskal's Minimum Spanning Tree Algorithm",
    description: "How does Kruskal's algorithm determine whether adding a candidate edge will create a cycle in the growing forest?",
    topic: "Graphs",
    difficulty: "Hard",
    options: [
      "By running a full BFS traversal on each edge addition",
      "Using a Disjoint Set Union (DSU / Union-Find) data structure to verify if both endpoints share the same representative",
      "By sorting vertices by degree",
      "Using Dijkstra's priority queue"
    ],
    correctAnswer: 1,
    explanation: "DSU finds the representative root of both vertices in nearly O(1) amortized time (with path compression and union by rank). If find(u) == find(v), adding edge (u, v) creates a cycle and is rejected.",
    hints: [
      "DSU maintains disjoint sets of connected components.",
      "If two endpoints already belong to the same component, what does an edge between them create?"
    ],
    tags: ["graphs", "mst", "dsu", "greedy"],
    prerequisites: ["Graphs", "Disjoint Set Union"],
    isAssessmentQuestion: false
  },

  // 28. HASHING - Medium
  {
    slug: "hashing-group-anagrams",
    title: "Group Anagrams Efficiently",
    description: "What is an effective hash map key to group anagram strings together in O(N * K) time where N is number of strings and K is max string length?",
    topic: "Hashing",
    difficulty: "Medium",
    options: [
      "Sum of ASCII values of characters",
      "Character frequency count tuple or delimiter-separated character counts (e.g. #1#0#2...)",
      "Length of the string",
      "First and last characters of the string"
    ],
    correctAnswer: 1,
    explanation: "Summing ASCII produces hash collisions (e.g. 'ac' vs 'bb'). An exact 26-character frequency tuple or string representation maps all anagrams to identical keys in O(K) time without sorting.",
    hints: [
      "Can two non-anagrams have the same sum of ASCII codes?",
      "An anagram has the exact same character counts for each letter a-z."
    ],
    tags: ["hashing", "strings", "anagrams"],
    prerequisites: ["Hash Maps", "Strings"],
    isAssessmentQuestion: false
  }
];

module.exports = seedQuestions;
