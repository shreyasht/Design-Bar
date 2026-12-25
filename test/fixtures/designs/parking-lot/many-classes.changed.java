import java.util.*;

enum Size { SMALL, MEDIUM, LARGE }

enum VehicleKind {
    MOTORCYCLE(Size.SMALL), CAR(Size.MEDIUM), TRUCK(Size.LARGE);

    private final Size smallest;

    VehicleKind(Size smallest) {
        this.smallest = smallest;
    }

    boolean fits(Size size) {
        return size.compareTo(smallest) >= 0;
    }
}

public class ParkingLot {
    private final SpotPlan spots;
    private final Pricing pricing = new FreeFirstHour(Map.of(VehicleKind.MOTORCYCLE, 10, VehicleKind.CAR, 20, VehicleKind.TRUCK, 50));
    private final Map<String, Stay> inside = new HashMap<>();

    public ParkingLot(int small, int medium, int large) {
        spots = new SpotPlan(small, medium, large);
    }

    public String enter(String plate, String vehicle, int minute) {
        if (inside.containsKey(plate)) return "ALREADY IN";
        VehicleKind kind = VehicleKind.valueOf(vehicle.toUpperCase());
        Optional<Spot> spot = spots.take(kind);
        if (spot.isEmpty()) return "FULL";
        inside.put(plate, new Stay(kind, spot.get(), minute));
        return spot.get().name();
    }

    public int leave(String plate, int minute) {
        Stay stay = inside.remove(plate);
        if (stay == null) return -1;
        stay.spot.release();
        return pricing.fee(stay.kind, minute - stay.since);
    }

    public int free(String size) {
        return spots.free(Size.valueOf(size.toUpperCase()));
    }
}

public interface Pricing {
    int fee(VehicleKind kind, int minutes);
}

public class FreeFirstHour implements Pricing {
    private final Map<VehicleKind, Integer> perHour;

    FreeFirstHour(Map<VehicleKind, Integer> perHour) {
        this.perHour = perHour;
    }

    public int fee(VehicleKind kind, int minutes) {
        return (Math.max(0, minutes - 60) + 59) / 60 * perHour.get(kind);
    }
}

class Stay {
    final VehicleKind kind;
    final Spot spot;
    final int since;

    Stay(VehicleKind kind, Spot spot, int since) {
        this.kind = kind;
        this.spot = spot;
        this.since = since;
    }
}

class Spot {
    private final Size size;
    private final int number;
    private boolean taken;

    Spot(Size size, int number) {
        this.size = size;
        this.number = number;
    }

    Size size() {
        return size;
    }

    String name() {
        return size.name().charAt(0) + "" + number;
    }

    boolean isFree() {
        return !taken;
    }

    void take() {
        taken = true;
    }

    void release() {
        taken = false;
    }
}

class SpotPlan {
    private final List<Spot> spots = new ArrayList<>();

    SpotPlan(int small, int medium, int large) {
        add(Size.SMALL, small);
        add(Size.MEDIUM, medium);
        add(Size.LARGE, large);
    }

    private void add(Size size, int count) {
        for (int i = 1; i <= count; i++) spots.add(new Spot(size, i));
    }

    /** Spots are kept from small to large and by number, so the first that fits is the right one. */
    Optional<Spot> take(VehicleKind kind) {
        Optional<Spot> found = spots.stream().filter(s -> s.isFree() && kind.fits(s.size())).findFirst();
        found.ifPresent(Spot::take);
        return found;
    }

    int free(Size size) {
        return (int) spots.stream().filter(s -> s.isFree() && s.size() == size).count();
    }
}
