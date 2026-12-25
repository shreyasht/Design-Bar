import java.util.*;

public class Elevators {
    private final List<Elevator> all = new ArrayList<>();

    public Elevators(int count, int floors) {
        for (int i = 1; i < count; i++) all.add(new Elevator(Kind.ORDINARY));
        all.add(new Elevator(Kind.EXPRESS));
    }

    public int request(int from, int to) {
        // The first of the fastest, so the lowest number wins.
        Ride ride = new Ride(from, to);
        Elevator best = all.stream().filter(e -> e.canDo(ride)).min(Comparator.comparingInt(e -> e.stepsTo(from))).get();
        best.give(ride);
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

/** How fast an elevator is and where it stops. */
enum Kind {
    ORDINARY(1), EXPRESS(2);

    private final int speed;

    Kind(int speed) {
        this.speed = speed;
    }

    boolean stopsAt(int floor) {
        return this == ORDINARY || floor == 0 || floor >= 10;
    }

    int travel(int from, int to) {
        return (Math.abs(from - to) + speed - 1) / speed;
    }

    int move(int floor, int target) {
        return floor + Integer.signum(target - floor) * Math.min(speed, Math.abs(target - floor));
    }
}

/** From one floor to another, with a stop at each. */
class Ride {
    final int from;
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
    int stepsFrom(int floor, Kind kind) {
        int rest = kind.travel(from, to) + 1;
        return pickedUp ? kind.travel(floor, to) + 1 : kind.travel(floor, from) + 1 + rest;
    }
}

class Elevator {
    private int floor;
    private final Deque<Ride> rides = new ArrayDeque<>();

    private final Kind kind;

    Elevator(Kind kind) {
        this.kind = kind;
    }

    boolean canDo(Ride ride) {
        return kind.stopsAt(ride.from) && kind.stopsAt(ride.to);
    }

    void give(Ride ride) {
        rides.add(ride);
    }

    int stepsTo(int target) {
        int steps = 0;
        int at = floor;
        for (Ride ride : rides) {
            steps += ride.stepsFrom(at, kind);
            at = ride.to;
        }
        return steps + kind.travel(at, target);
    }

    void step() {
        if (rides.isEmpty()) return;
        Ride ride = rides.peek();
        if (floor == ride.nextStop()) {
            if (ride.stop()) rides.remove();
        } else {
            floor = kind.move(floor, ride.nextStop());
        }
    }

    int openRides() {
        return rides.size();
    }

    int floor() {
        return floor;
    }
}
