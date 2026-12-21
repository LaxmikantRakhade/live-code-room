// Starter code for each language, loaded when the language changes.
// Every template solves the same problem (Two Sum), so the languages are easy to compare.

export const LANGUAGES = [
  { id: "javascript", label: "JavaScript" },
  { id: "python", label: "Python" },
  { id: "c", label: "C" },
  { id: "cpp", label: "C++" },
  { id: "java", label: "Java" },
];

export const TEMPLATES = {
  javascript: `// Welcome to Live Code Room.
// Everyone with edit access can type here at the same time.
// Press Run (Ctrl/Cmd + Enter) to execute the code; the output is shared with the room.

function twoSum(nums, target) {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const need = target - nums[i];
    if (seen.has(need)) return [seen.get(need), i];
    seen.set(nums[i], i);
  }
  return [];
}

console.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]
`,
  python: `# Two Sum (Python)
# Type program input in the "Input" box and read it with input()

def two_sum(nums, target):
    seen = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i
    return []

print(two_sum([2, 7, 11, 15], 9))  # [0, 1]
`,
  c: `// Two Sum (C)
// Type program input in the "Input" box and read it with scanf()
#include <stdio.h>

int main() {
    int nums[] = {2, 7, 11, 15};
    int n = 4, target = 9;

    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++)
            if (nums[i] + nums[j] == target)
                printf("[%d, %d]\\n", i, j);

    return 0;
}
`,
  cpp: `// Two Sum (C++)
#include <bits/stdc++.h>
using namespace std;

vector<int> twoSum(vector<int>& nums, int target) {
    unordered_map<int, int> seen;
    for (int i = 0; i < (int)nums.size(); i++) {
        int need = target - nums[i];
        if (seen.count(need)) return {seen[need], i};
        seen[nums[i]] = i;
    }
    return {};
}

int main() {
    vector<int> nums = {2, 7, 11, 15};
    vector<int> ans = twoSum(nums, 9);
    cout << "[" << ans[0] << ", " << ans[1] << "]" << endl;
    return 0;
}
`,
  java: `// Two Sum (Java)
// Any public class name works: the server renames it to Main
import java.util.*;

public class Main {
    static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) return new int[]{seen.get(need), i};
            seen.put(nums[i], i);
        }
        return new int[0];
    }

    public static void main(String[] args) {
        System.out.println(Arrays.toString(twoSum(new int[]{2, 7, 11, 15}, 9)));
    }
}
`,
};

const normalize = (s) => s.replace(/\r\n/g, "\n").trim();
const STARTERS = new Set(Object.values(TEMPLATES).map(normalize));

/** True when the code is empty or an unmodified template, i.e. safe to replace without asking. */
export const isTemplate = (code) => !normalize(code) || STARTERS.has(normalize(code));
