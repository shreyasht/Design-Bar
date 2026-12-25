import java.util.*;

class Elevators {
    int[] at;
    List<List<Integer>> stops = new ArrayList<>();

    public Elevators(int count, int floors) {
        at = new int[count];
        for (int i = 0; i < count; i++) stops.add(new ArrayList<>());
    }

    public int request(int from, int to) {
        int best = -1, least = 0;
        for (int i = 0; i < at.length; i++) {
            boolean express = i == at.length - 1;
            if (express && (from > 0 && from < 10 || to > 0 && to < 10)) continue;
            int steps = 0, floor = at[i], speed = express ? 2 : 1;
            for (int stop : stops.get(i)) {
                steps += (Math.abs(stop - floor) + speed - 1) / speed + 1;
                floor = stop;
            }
            steps += (Math.abs(from - floor) + speed - 1) / speed;
            if (best < 0 || steps < least) {
                best = i;
                least = steps;
            }
        }
        stops.get(best).add(from);
        stops.get(best).add(to);
        return best + 1;
    }

    public int step(int steps) {
        int open = 0;
        for (int i = 0; i < at.length; i++) {
            List<Integer> todo = stops.get(i);
            for (int s = 0; s < steps && !todo.isEmpty(); s++) {
                if (todo.get(0) == at[i]) todo.remove(0);
                else {
                    int far = todo.get(0) - at[i], most = i == at.length - 1 ? 2 : 1;
                    at[i] += Math.max(-most, Math.min(most, far));
                }
            }
            open += (todo.size() + 1) / 2;
        }
        return open;
    }

    public int floor(int elevator) {
        return at[elevator - 1];
    }
}
