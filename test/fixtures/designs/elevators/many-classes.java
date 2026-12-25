import java.util.*;

public class Elevators {
    private final List<Elevator> all = new ArrayList<>();

    public Elevators(int count, int floors) {
        for (int i = 0; i < count; i++) all.add(new Elevator());
    }

    public int request(int from, int to) {
        // The first of the fastest, so the lowest number wins.
        Elevator best = Collections.min(all, Comparator.comparingInt(e -> e.stepsTo(from)));
        best.give(new Ride(from, to));
        return all.indexOf(best) + 1;
    }

    public int step(int steps) {
        int open = 0;
        for (Elevator elevator : all) {
            for (int i = 0; i < steps; i++) elevator.step();
            open += elevator.openRides();
        }
        return open;
    }

    public int floor(int elevator) {
        return all.get(elevator - 1).floor();
    }
}

/** From one floor to another, with a stop at each. */
class Ride {
    private final int from;
    final int to;
    private boolean pickedUp;

    Ride(int from, int to) {
        this.from = from;
        this.to = to;
    }

    int nextStop() {
        return pickedUp ? to : from;
    }

    /** Returns whether that was the last stop. */
    boolean stop() {
        boolean finished = pickedUp;
        pickedUp = true;
        return finished;
    }

    /** What's still to do, for an elevator that's at this floor now. */
    int stepsFrom(int floor) {
        int rest = Elevator.travel(from, to) + 1;
        return pickedUp ? Elevator.travel(floor, to) + 1 : Elevator.travel(floor, from) + 1 + rest;
    }
}

class Elevator {
    private int floor;
    private final Deque<Ride> rides = new ArrayDeque<>();

    static int travel(int from, int to) {
        return Math.abs(from - to);
    }

    void give(Ride ride) {
        rides.add(ride);
    }

    int stepsTo(int target) {
        int steps = 0;
        int at = floor;
        for (Ride ride : rides) {
            steps += ride.stepsFrom(at);
            at = ride.to;
        }
        return steps + travel(at, target);
    }

    void step() {
        if (rides.isEmpty()) return;
        Ride ride = rides.peek();
        if (floor == ride.nextStop()) {
            if (ride.stop()) rides.remove();
        } else {
            floor += Integer.signum(ride.nextStop() - floor);
        }
    }

    int openRides() {
        return rides.size();
    }

    int floor() {
        return floor;
    }
}
