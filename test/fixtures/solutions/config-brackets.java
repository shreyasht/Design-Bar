import java.util.*;

class Solution {
    public boolean isValid(String text) {
        Deque<Character> open = new ArrayDeque<>();
        for (char c : text.toCharArray()) {
            if ("([{".indexOf(c) >= 0) open.push(c);
            int kind = ")]}".indexOf(c);
            if (kind >= 0 && (open.isEmpty() || open.pop() != "([{".charAt(kind))) return false;
        }
        return open.isEmpty();
    }
}
