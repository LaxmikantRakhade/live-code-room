// Har language ka shuruaati code (language badlo to ye aata hai, agar code badla nahi hai)
// Sab me same problem: Two Sum, taaki fark samajh aaye

export const LANGUAGES = [
  { id: "javascript", label: "JavaScript" },
  { id: "python", label: "Python" },
  { id: "c", label: "C" },
  { id: "cpp", label: "C++" },
  { id: "java", label: "Java" },
];

export const TEMPLATES = {
  javascript: `// Live Code Interview Room me swagat hai 👋
// Dono log yahan saath me code likh sakte ho.
// "Run" dabao, output neeche dikhega.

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
# Input chahiye to neeche "Input" box me likho, input() se padho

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
// Input chahiye to neeche "Input" box me likho, scanf se padho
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
// Class ka naam kuch bhi rakho, server khud Main bana deta hai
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

const norm = (s) => s.replace(/\r\n/g, "\n").trim(); // spaces ka fark ignore
export const isTemplate = (code) => !norm(code) || Object.values(TEMPLATES).some((t) => norm(t) === norm(code)); // code khaali hai ya koi template hi hai?
