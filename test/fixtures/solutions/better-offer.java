import java.util.*;

class Solution {
    public int[] daysToWait(int[] offers) {
        int[] wait = new int[offers.length];
        Deque<Integer> open = new ArrayDeque<>(); // days still waiting, lowest offer on top
        for (int day = 0; day < offers.length; day++) {
            while (!open.isEmpty() && offers[open.peek()] < offers[day]) {
                int earlier = open.pop();
                wait[earlier] = day - earlier;
            }
            open.push(day);
        }
        return wait;
    }
}
