import java.util.*;

class ParkingLot {
    String[][] who;
    Map<String, Integer> since = new HashMap<>();
    Map<String, String> what = new HashMap<>();

    public ParkingLot(int small, int medium, int large) {
        who = new String[][] {new String[small], new String[medium], new String[large]};
    }

    public String enter(String plate, String vehicle, int minute) {
        if (since.containsKey(plate)) return "ALREADY IN";
        int from = vehicle.equals("motorcycle") ? 0 : vehicle.equals("car") ? 1 : 2;
        for (int size = from; size < 3; size++) {
            for (int i = 0; i < who[size].length; i++) {
                if (who[size][i] == null) {
                    who[size][i] = plate;
                    since.put(plate, minute);
                    what.put(plate, vehicle);
                    return "SML".charAt(size) + "" + (i + 1);
                }
            }
        }
        return "FULL";
    }

    public int leave(String plate, int minute) {
        if (!since.containsKey(plate)) return -1;
        for (String[] row : who) {
            for (int i = 0; i < row.length; i++) if (plate.equals(row[i])) row[i] = null;
        }
        int minutes = minute - since.remove(plate);
        String vehicle = what.remove(plate);
        return Math.max(1, (minutes + 59) / 60) * 20;
    }

    public int free(String size) {
        int count = 0;
        for (String plate : who[size.equals("small") ? 0 : size.equals("medium") ? 1 : 2]) if (plate == null) count++;
        return count;
    }
}
