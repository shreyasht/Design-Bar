import java.util.*;

public class VendingMachine {
    private final Map<String, Slot> slots = new HashMap<>();
    private final Coins till = new Coins();
    private final CoinPayment coins = new CoinPayment(till);

    public VendingMachine(int ones, int twos, int fives, int tens) {
        till.add(1, ones);
        till.add(2, twos);
        till.add(5, fives);
        till.add(10, tens);
    }

    public int stock(String slot, String product, int price, int count) {
        return slots.computeIfAbsent(slot, s -> new Slot()).fill(product, price, count);
    }

    public int insert(String money) {
        coins.insert(money);
        return coins.paidIn();
    }

    public String choose(String slot) {
        Slot chosen = slots.get(slot);
        if (chosen == null || chosen.isEmpty()) return "SOLD OUT";
        Receipt receipt = coins.pay(chosen.price());
        if (!receipt.paid) return receipt.text;
        return (chosen.take() + " " + receipt.text).trim();
    }

    public String cancel() {
        return coins.giveBack();
    }
}

/** What came of paying: the change, or why it didn't work. */
class Receipt {
    final boolean paid;
    final String text;

    private Receipt(boolean paid, String text) {
        this.paid = paid;
        this.text = text;
    }

    static Receipt paid(String change) {
        return new Receipt(true, change);
    }

    static Receipt refused(String why) {
        return new Receipt(false, why);
    }
}

/** The coins one person has put in, and what the machine owes them. */
class CoinPayment {
    private final Coins till;
    private Coins putIn = new Coins();

    CoinPayment(Coins till) {
        this.till = till;
    }

    void insert(String money) {
        for (int coin : Coins.VALUES) if (money.equals(String.valueOf(coin))) putIn.add(coin, 1);
    }

    int paidIn() {
        return putIn.total();
    }

    Receipt pay(int price) {
        if (putIn.total() < price) return Receipt.refused("NOT ENOUGH");
        Optional<Coins> change = till.plus(putIn).pick(putIn.total() - price);
        if (change.isEmpty()) return Receipt.refused("NO CHANGE");
        till.addAll(putIn);
        till.removeAll(change.get());
        putIn = new Coins();
        return Receipt.paid(change.get().toString());
    }

    String giveBack() {
        String all = putIn.toString();
        putIn = new Coins();
        return all;
    }
}

/** How many there are of each coin. */
class Coins {
    static final int[] VALUES = {10, 5, 2, 1};
    private final Map<Integer, Integer> counts = new HashMap<>();

    void add(int coin, int count) {
        counts.merge(coin, count, Integer::sum);
    }

    void addAll(Coins other) {
        other.counts.forEach(this::add);
    }

    void removeAll(Coins other) {
        other.counts.forEach((coin, count) -> add(coin, -count));
    }

    Coins plus(Coins other) {
        Coins both = new Coins();
        both.addAll(this);
        both.addAll(other);
        return both;
    }

    int total() {
        int sum = 0;
        for (int coin : VALUES) sum += coin * count(coin);
        return sum;
    }

    /** This amount in coins, biggest first, or nothing if it doesn't come out. */
    Optional<Coins> pick(int amount) {
        Coins picked = new Coins();
        for (int coin : VALUES) {
            int count = Math.min(amount / coin, count(coin));
            picked.add(coin, count);
            amount -= coin * count;
        }
        return amount == 0 ? Optional.of(picked) : Optional.empty();
    }

    private int count(int coin) {
        return counts.getOrDefault(coin, 0);
    }

    @Override
    public String toString() {
        StringJoiner text = new StringJoiner(" ");
        for (int coin : VALUES) for (int i = 0; i < count(coin); i++) text.add(String.valueOf(coin));
        return text.toString();
    }
}

class Slot {
    private String product = "";
    private int price;
    private int count;

    int fill(String product, int price, int count) {
        this.count = product.equals(this.product) ? this.count + count : count;
        this.product = product;
        this.price = price;
        return this.count;
    }

    boolean isEmpty() {
        return count == 0;
    }

    int price() {
        return price;
    }

    String take() {
        count--;
        return product;
    }
}
